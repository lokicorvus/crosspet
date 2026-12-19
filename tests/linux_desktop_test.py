"""Linux shell regressions found on Fedora KDE. No running desktop required."""

import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.linux import app, tray, window  # noqa: E402


class DesktopTests(unittest.TestCase):
    def test_initial_character_matches_web_before_opening_settings(self):
        for saved, expected in ((None, "claude"), ("removed", "claude"), ("gpt", "gpt")):
            with self.subTest(saved=saved):
                pet = object.__new__(app.CrossPetApp)
                pet.character_ids = ["claude", "gpt"]
                pet.config = mock.Mock()
                pet.config.get_str.return_value = saved
                pet.js = mock.Mock()
                pet._restore_character()
                self.assertEqual(pet.js.called, saved == "gpt")
                self.assertEqual(pet.current_id, expected)
                pet.config.set.assert_not_called()

    def test_tray_unbinds_middle_click_before_replacing_menu(self):
        icon = object.__new__(tray.TrayIcon)
        icon._status_icon = icon._menu = None
        icon._indicator = mock.Mock()
        icon._build_menu = mock.MagicMock()
        with mock.patch.object(tray, "Gtk") as gtk:
            icon.refresh_menu()
            icon._indicator.reset_mock()
            icon.refresh_menu()
            self.assertEqual(icon._indicator.method_calls, [
                mock.call.set_secondary_activate_target(None),
                mock.call.set_menu(icon._menu),
                mock.call.set_secondary_activate_target(gtk.MenuItem.return_value),
            ])

    def test_alpha_spans_preserve_holes_and_reapply_on_zoom(self):
        surface = object.__new__(window.PetSurface)
        surface.win, surface.webview = mock.Mock(), mock.Mock()
        surface.hidden = surface.yielding = surface.use_layer_shell = False
        surface._hit_rects = []
        surface._hit_json = None
        surface.zoom = 1
        rows = "[[0,0,3,1],[5,0,2,1]]"
        first = surface.update_hit_rects(rows)
        self.assertIs(surface.update_hit_rects(rows), first)
        self.assertIs(surface.update_hit_rects("incomplete"), first)
        apply = surface.win.input_shape_combine_region
        apply.assert_called_once()
        self.assertFalse(apply.call_args.args[0].contains_point(4, 0))
        surface.set_zoom(1.5)
        scaled = apply.call_args.args[0]
        self.assertTrue(scaled.contains_point(8, 1))
        self.assertFalse(scaled.contains_point(6, 1))
        surface.update_hit_rects([])
        self.assertTrue(apply.call_args.args[0].is_empty())


if __name__ == "__main__":
    unittest.main()
