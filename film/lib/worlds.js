// Reusable scene builders. A world is {scene, update(lt, center?), ...}; shots add their own props and cameras.
import { THREE, rng, clamp, lerp } from './core.js';
import * as E from './env.js';
import * as F from './fx.js';
const T = THREE;

/** a storm: dark sky + clouds, rain, lit ground, and scripted strikes [{t0, from, to, seed, w}] that flash the whole scene */
export function stormWorld(S, { ground = 'grass', strikes = [], rainN = 700, hemi = .55, fog = '#2b3447', far = 140, groundTint = 0x8a96a8, skyCols = {} } = {}) {
  const scene = new T.Scene(); scene.environment = S.env; scene.environmentIntensity = .25; scene.fog = new T.Fog(fog, 18, far);
  const sky = F.stormSky(scene, skyCols);
  const G = strikes.length > 6 ? .35 : 1;  // many strikes at once would strobe the whole frame: light each one less
  const L = E.lights(scene, { sun: [-8, 14, 6], sunCol: 0x9bb4ff, sunI: .7, sky: 0x6c7fa8, ground: 0x20242c, hemiI: hemi, shadow: 12 });
  const tex = { grass: E.grassTex(), road: E.asphaltTex(), sand: E.paveTex() }[ground] || E.grassTex();
  const g = E.ground(400, 400, tex, 0, groundTint); tex.repeat?.set?.(60, 60); scene.add(g);
  const rn = F.rain(rainN); scene.add(rn);
  const bolts = strikes.map(s => { const b = F.bolt(s.from, s.to, { seed: s.seed || 1, w: s.w || .05, amp: s.amp || .07, branches: s.branches ?? 5 }); scene.add(b); return { s, b }; });
  const w = {
    scene, L, sky, rain: rn, bolts,
    update(lt, center = [0, 0, 0]) {
      rn.userData.at(lt, center); let f = 0;
      for (const { s, b } of bolts) { b.userData.set(F.strike(lt, s.t0, s.d || .38)); f = Math.max(f, F.flash(lt, s.t0, s.fd || .55)); }
      f *= G; sky.flash(f * .3); L.hemi.intensity = hemi + f * 1.4; L.sun.intensity = .7 + f * 1.8; w.f = f;
    },
  };
  return w;
}
