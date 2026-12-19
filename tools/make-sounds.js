// node tools/make-sounds.js 重新生成随包的短音。用固定种子提前合成，运行时不需要振荡器、音频线程或联网。
const fs = require('node:fs')
const path = require('node:path')
const rate = 44100, pi = Math.PI, sin = Math.sin
const output = path.resolve(__dirname, '../app/web/sounds')
const hz = midi => 440 * 2 ** ((midi - 69) / 12)

function render(seconds, peak, compose, { adaptiveFade = false } = {}) {
  const samples = new Float64Array(Math.round(seconds * rate))
  let seed = 0x65d1c4
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1)
  function mix(start, duration, sample) {
    const at = Math.round(start * rate)
    const length = Math.min(samples.length - at, Math.round(duration * rate))
    // 开包的齿口和敲击只有几毫秒，淡出最多占四分之一。原有提示、翻牌仍按 25ms 淡出。
    const fadeSamples = adaptiveFade ? Math.min(rate * .025, length / 4) : rate * .025
    for (let i = 0; i < length; i++) {
      const fade = Math.min(1, (length - 1 - i) / fadeSamples)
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
  // 音高连续滑过，按频率积分保持相位连续。软起音的气流、短促的问句共用。
  function glide(start, duration, from, to, gain) {
    mix(start, duration, (t, u) => {
      const p = 2 * pi * t * (from + (to - from) * u / 2)
      return gain * sin(pi * u) ** 1.5 * (sin(p) + .12 * sin(2 * p))
    })
  }
  // 缓慢展开的弦乐和声，每根弦的起伏和音高略微错开。
  function swell(start, duration, chord, gain) {
    chord.forEach((midi, i) => {
      const w = 2 * pi * hz(midi)
      mix(start + .012 * i, duration, (t, u) => {
        const p = w * t + .12 * sin(29 * t + i), env = sin(pi * u) ** 1.3 * (1 - u)
        return gain * env * (.58 * sin(p) + .42 * sin(1.005 * p + i) + .2 * sin(2 * p) + .09 * sin(3 * p))
      })
    })
  }
  compose({ note, paper, tap, random, glide, swell })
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
  const transient = (seconds, peak, compose) => render(seconds, peak, compose, { adaptiveFade: true })
  const sounds = {
    // 完成提示只有一对轻柔的升音，和抽卡的高音区分开。
    done: render(.79, .195, ({ note }) => {
      note(0, 71, .78, .109, .075)
      note(.128, 76, .91, .137, .08)
      note(.131, 64, .19, .094, .04)
    }),
    // 等你选择时先轻敲两下，再上扬。
    ask: transient(.55, .198, ({ tap, note, glide }) => {
      for (const t of [0, .094]) {
        tap(t, 468, .46)
        note(t, 74, .7, .029, .055)
      }
      glide(.222, .138, 675, 886, .6)
      note(.316, 81, .68, .049, .05)
    }),
    // 卡包落到桌面，弹起再落下。撕开时齿口由慢到快，最后封边绷断。
    pack: transient(.39, .23, ({ paper, tap, glide, random }) => {
      paper(0, .164, .35, 400, 2500, .46)
      glide(.022, .118, 336, 116, .17)
      tap(.138, 153, .64); paper(.126, .053, .45, 750, 4400)
      tap(.224, 224, .32)
      for (let i = 0; i < 16; i++) {
        const t = .133 + i * .012 + .005 * random()
        paper(t, .012 + .007 * random(), (.55 + .28 * random()) * (1 - i / 16), 1200, 5800, .7)
      }
    }),
    tear: transient(.345, .208, ({ paper, random, tap }) => {
      paper(.01, .253, .43, 1180, 4700, .64)
      for (let i = 0; i < 23; i++) {
        const t = .005 + .243 * (1 - (1 - i / 23) ** 1.38) + .0015 * random()
        paper(t, .006 + .003 * random(), .81 + .37 * random(), 940, 6200, .66)
        tap(t, 375 + 125 * random(), .105)
      }
      tap(.253, 334, .42); paper(.241, .045, .76, 1700, 8100, .46)
    }),
    deal: transient(.51, .17, ({ paper, tap }) => {
      for (let i = 0; i < 4; i++) {
        const t = i * .09
        paper(t, .09, .43, 690, 2900, 1.52)
        tap(t + .071, 272 + i * 32, .29)
      }
    }),
    // 透光只用逐渐聚拢的风声和弦音，不在揭晓前报出稀有度。
    packRise: transient(.55, .122, ({ paper, glide, swell }) => {
      paper(0, .54, .53, 370, 1230, 3.9)
      glide(.085, .435, 207, 659, .087)
      swell(.16, .421, [71, 83], .115)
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
