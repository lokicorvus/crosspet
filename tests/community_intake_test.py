"""纯本地验证飞书附件和批次，不需要联网、配置或真实钥匙串。"""
from pathlib import Path
import io
import sys
import unittest
from unittest.mock import patch
import uuid
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tools import community_intake as intake


def picture(width=20, height=30, fmt='PNG'):
    f = io.BytesIO()
    Image.new('RGB', (width, height)).save(f, fmt)
    return f.getvalue()


class Check(unittest.TestCase):
    def setUp(self):
        self.receiver = intake.Receiver({'app_id':'test', 'base':'base', 'table':'tbl'}, lambda: 'fake')
        self.batch = str(uuid.uuid4())
        self.app = intake.make_app(self.receiver, 'test-session')
        self.app.config.update(TESTING=True, LOCAL_HOST='localhost')
        self.client = self.app.test_client()
        self.headers = {'Origin':'http://localhost', 'X-CrossPet-Session':'test-session'}

    def send(self, images, author='作者', note=''):
        return self.client.post('/submit', data={'batch':self.batch,'author':author,'note':note,
            'images':[(io.BytesIO(raw), 'personal-name.png') for raw in images]}, headers=self.headers)

    def test_guard(self):
        self.assertEqual(self.client.get('/app/web/cards.html',headers={'Host':'other.invalid'}).status_code,403)
        for headers in ({}, {'Origin':'null'}, {'Origin':'https://other.invalid', 'X-CrossPet-Session':'test-session'}):
            self.assertEqual(self.client.post('/submit',headers=headers).status_code,403)
        self.assertEqual(self.client.get('/app/web/../../tools/community_intake.py').status_code,404)
        self.assertNotIn('Access-Control-Allow-Origin',self.client.get('/app/web/cards.html',headers={'Origin':'null'}).headers)

    @patch('webbrowser.open')
    @patch.object(intake, 'keychain',side_effect=AssertionError('unexpected keychain access'))
    def test_public_needs_no_credentials(self,_,opened):
        intake.serve(None, 0, True, remote=True)
        opened.assert_called_once_with('https://crosspet-intake.onrender.com/')

    @patch.object(intake, 'feishu')
    def test_validate_before_send(self, api):
        raw=picture()
        for images in ([], [raw]*11, [raw, picture(30,20)], [b'invalid']):
            self.assertEqual(self.send(images).status_code,400)
        for author in ('  ', 'a'*17, 'https://test.co', 'QQ群 123456'):
            self.assertEqual(self.send([raw],author).status_code,400)
        self.assertEqual(self.send([raw],note='http://test').status_code,400)
        with patch.object(intake, 'MAX_FILE', 1):
            self.assertEqual(self.send([raw]).get_json()['error'],'size')
        api.assert_not_called()

    @patch.object(intake.time, 'sleep')
    @patch.object(intake, 'feishu')
    def test_ten_per_batch_and_no_duplicate(self, api, _):
        images=[picture(fmt=fmt) for fmt in ['PNG','JPEG','WEBP']]+[picture()]*7
        api.side_effect = [{'tenant_access_token':'token'}]+[
            {'data':{'file_token':str(i)}} for i in range(10)]+[
            {'data':{'records':[{'record_id':str(i)} for i in range(10)]}}]
        for _ in range(2):
            res=self.send(images,note='一组')
            self.assertEqual(res.get_json(),{'ok':True,'batch':self.batch,'count':10})
        self.assertEqual(api.call_count,12)
        rows=api.call_args.kwargs['json']['records']
        self.assertEqual(len({r['fields']['投稿编号'] for r in rows}),10)
        for i,row in enumerate(rows):
            f=row['fields']
            self.assertEqual((f['批次号'],f['审核状态'],f['署名'],f['备注']),(self.batch,'待审核','作者','一组'))
            self.assertEqual(f['卡面'],[{'file_token':str(i)}])
            self.assertNotIn('personal-name',api.call_args_list[i+1].kwargs['data']['file_name'])
        self.assertEqual(self.send(images,note='改变内容').status_code,400)
        self.assertEqual(api.call_count,12)

    @patch.object(intake.time,'sleep')
    @patch.object(intake,'feishu')
    def test_partial_retry_and_missing_receipt(self, api, _):
        auth={'tenant_access_token':'token'}
        api.side_effect=[auth,{'data':{'file_token':'A'}},intake.IntakeError('connection'),
                         auth,{'data':{'file_token':'B'}},{'data':{'records':[]}},
                         auth,{'data':{'records':[{'record_id':'a'},{'record_id':'b'}]}}]
        images=[picture(),picture()]
        self.assertEqual(self.send(images).status_code,502)
        self.assertEqual(self.send(images).get_json()['error'],'receipt')
        self.assertEqual(self.send(images).status_code,200)
        self.assertEqual(len([c for c in api.call_args_list if 'upload_all' in c.args[0]]),3)
        self.assertEqual(api.call_args_list[5].kwargs['params'],api.call_args_list[-1].kwargs['params'])


if __name__ == '__main__':
    unittest.main()
