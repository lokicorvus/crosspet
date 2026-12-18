// node tools/make-sounds.js 重新生成随包的短音。用固定种子提前合成，运行时不需要振荡器、音频线程或联网。
const fs = require('node:fs')
const path = require('node:path')
const rate = 44100, pi = Math.PI, sin = Math.sin
const output = path.resolve(__dirname, '../app/web/sounds')
const hz = midi => 440 * 2 ** ((midi - 69) / 12)

function render(seconds, peak, compose) {
  const samples = new Float64Array(Math.round(seconds * rate))
  let seed = 0x65d1c4
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1)
  function mix(start, duration, sample) {
    const at = Math.round(start * rate)
    const length = Math.min(samples.length - at, Math.round(duration * rate))
    for (let i = 0; i < length; i++) {
      const fade = Math.min(1, (length - 1 - i) / (rate * .025))
      samples[at + i] += sample(i / rate, i / length) * fade
    }
  }
  // 羊毛槌敲在音条上。高次泛音先衰减，留一点点失谐的琴体共鸣。
  function note(start, midi, gain, decay = .145, glass = .16) {
    const w = 2 * pi * hz(midi)
    mix(start, decay * 6, t => {
      const p = w * t, a = Math.exp(-t / decay), attack = 1 - Math.exp(-t / .0038)
      return gain * attack * a * (.77 * sin(p) + .17 * sin(p * 1.003) +
        .18 * a * sin(2.003 * p) + glass * a * a * sin(p * 3.98) + .11 * Math.exp(-t * 70) * sin(p * 2.76))
    })
  }
  // 带通噪声模拟包装纸和卡片。扫过时中心频率平滑改变，每个齿口都有不同的落点。
  function paper(start, duration, gain, low, high, sweep = 1) {
    let a = 0, b = 0
    mix(start, duration, (_, u) => {
      const x = random(), k = 2 * pi / rate * (1 + (sweep - 1) * u)
      a += (x - a) * (1 - Math.exp(-low * k))
      b += (x - b) * (1 - Math.exp(-high * k))
      return gain * sin(pi * u) ** .8 * (b - a)
    })
  }
  function tap(start, freq, gain) {
    mix(start, .085, t => gain * Math.exp(-t * 68) * (1 - Math.exp(-t * 2600)) *
      (sin(2 * pi * (freq * t + 1.1 * (1 - Math.exp(-t * 130)))) + .24 * sin(2 * pi * freq * 2.34 * t)))
  }
  compose({ note, paper, tap, random })
  // 两个很短的房间反射，避免耳机里过于干涩。
  for (const [ms, weight] of [[27, .07], [43, .035]]) {
    const lag = Math.round(rate * ms / 1000)
    for (let i = samples.length - 1; i >= lag; i--) samples[i] += samples[i - lag] * weight
  }
  let max = 0
  for (const v of samples) max = Math.max(max, Math.abs(v))
  const bytes = samples.length * 2, out = Buffer.alloc(44 + bytes)
  out.write('RIFF'); out.writeUInt32LE(36 + bytes, 4); out.write('WAVEfmt ', 8)
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22)
  out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28)
  out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34)
  out.write('data', 36); out.writeUInt32LE(bytes, 40)
  samples.forEach((v, i) => {
    const edge = Math.min(1, i / 18, (samples.length - 1 - i) / 882)
    out.writeInt16LE(Math.round(v / max * peak * edge * 32767), 44 + i * 2)
  })
  return out
}

function make() {
  const sounds = {
    // 完成提示只有一对轻柔的升音，和抽卡的高音区分开。
    done: render(.79, .195, ({ note }) => {
      note(0, 71, .78, .109, .075)
      note(.128, 76, .91, .137, .08)
      note(.131, 64, .19, .094, .04)
    }),
    pack: render(.29, .18, ({ paper, tap }) => {
      paper(0, .19, .47, 520, 3200, .42); tap(.121, 225, .32); paper(.108, .08, .29, 1700, 6100)
    }),
    tear: render(.345, .29, ({ paper, random, tap }) => {
      paper(0, .27, .72, 1450, 5300, .55)
      for (let i = 0; i < 25; i++) {
        const t = i * .0094 + .002 * random()
        paper(t + .004, .012 + .006 * random(), .93 + .44 * random(), 1100, 7200, .6)
        if (!(i % 4)) tap(t + .005, 540 + 130 * random(), .18)
      }
      tap(.245, 307, .23)
    }),
    deal: render(.55, .165, ({ paper, tap }) => {
      for (let i = 0; i < 4; i++) {
        const t = i * .09
        paper(t, .143, .45, 680, 3500, 1.65); tap(t + .097, 315 + i * 44, .2)
      }
    }),
    flip: render(.136, .163, ({ paper, tap }) => {
      paper(0, .086, .52, 720, 4000, .68); tap(.052, 427, .24)
    }),
    sparkle: render(.49, .169, ({ paper, tap, note }) => {
      paper(0, .084, .58, 720, 4000, .68); tap(.044, 435, .23)
      note(.054, 83, .25, .069); note(.1, 88, .15, .071)
    }),
    rise: render(.61, .12, ({ paper, note }) => {
      paper(0, .53, .67, 460, 1950, 3.2)
      for (let i = 0; i < 4; i++) note(i * .105, [71, 76, 78, 83][i], .12 + i * .026, .086)
    }),
  }
  // 同一组五声音阶动机，稀有度越高多一层和声，不靠提高响度来区分。
  for (const [tier, melody] of Object.entries({
    ssr: [76, 80, 83, 88], ur: [76, 78, 83, 88, 90, 92], lr: [71, 76, 80, 83, 85, 88, 92, 95]
  })) {
    sounds[tier] = render(.83 + melody.length * .075, .208, ({ note, paper, tap }) => {
      paper(0, .55, .38, 400, 1400, 3)
      tap(.006, 192, .4)
      note(0, 52, .42, .15, .05); note(.015, 59, .42, .18)
      melody.forEach((n, i) => note(.018 + .073 * i, n, .62 - i * .04, .173, .105))
      note(.036 + .073 * (melody.length - 1), 76, .38, .16)
    })
  }
  return sounds
}

if (require.main === module) {
  fs.mkdirSync(output, { recursive: true })
  for (const [id, bytes] of Object.entries(make())) fs.writeFileSync(path.join(output, id + '.wav'), bytes)
}
module.exports = { make }
