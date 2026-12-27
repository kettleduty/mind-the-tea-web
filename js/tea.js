// Draws the tea, the china rim round it and the ring that counts down on the
// rim. One small program runs on the graphics chip for every dot on the screen.

import { RIPPLES, BUBBLES, DROPS, RIM, CORNER, DRINKS } from './picture.js';
import { Sharpness } from './sharp.js';

const VERTEX = `#version 300 es
in vec2 at;
void main() { gl_Position = vec4(at, 0.0, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
out vec4 colour;

uniform vec2 uSize;        // the screen, in points
uniform float uScale;      // dots per point
uniform float uTime;
uniform vec2 uSlope;       // which way the tea leans, and how far
uniform float uHold;       // the lean that takes it over the rim
uniform float uLevel;      // 1 is a full cup, 0 an empty one
uniform float uChop;       // how choppy the surface is
uniform float uFlow;       // how fast tea is going over
uniform vec3 uEdge;        // how much light the drink soaks up where it is
uniform vec3 uMiddle;      //   shallow, deep and deepest
uniform vec3 uShadow;
uniform vec4 uRipples[${RIPPLES}]; // x, y, age, size
uniform vec4 uBubbles[${BUBBLES}]; // x, y, size, how solid
uniform vec4 uDrops[${DROPS}];     // x, y, size, height
uniform vec4 uLip;         // where tea is going over, and the way out from there
uniform vec2 uLipSize;     // how far the lip reaches along the rim, and back
uniform vec3 uWet;         // where tea last went over, and how wet it left it
uniform vec4 uStream;      // the pour: x, y, how far through, 1 if pouring
uniform float uSpread;     // how far the first tea has run across the cup
uniform float uRing;       // how much of the countdown is left, or -1

const float RIM = ${RIM}.0;
const float CORNER = ${CORNER}.0;
const float FLOOR = 52.0;  // how far in the wall of the cup reaches

const vec3 LIGHT = vec3(-0.42, 0.55, 0.72);
const vec3 WARM = vec3(1.0, 0.90, 0.74);
const vec3 GOLD = vec3(1.0, 0.80, 0.50);

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec3 hex(vec3 c) { return pow(c, vec3(2.2)); }

// How far inside the cup a dot is, and the way out from there. Every line drawn
// at one depth is a box with corners as round as the rim's, so that tea drawing
// back from the wall never comes to a point. On the rim it is less than nothing.
vec3 where(vec2 p, vec2 b) {
  vec2 a = abs(p) - b + CORNER;
  vec2 way = sign(p);
  float across = a.x - a.y;
  float in1;
  if (abs(across) < CORNER) {
    in1 = 0.5 * (sqrt(2.0 * CORNER * CORNER - across * across) - a.x - a.y);
    if (in1 < 0.0) in1 = CORNER - length(a);
    way *= normalize(max(a + max(in1, 0.0), 1e-3));
  } else {
    in1 = CORNER - max(a.x, a.y);
    way *= a.x > a.y ? vec2(1, 0) : vec2(0, 1);
  }
  return vec3(way, in1);
}

// How far in from the rim the tea stops. Less than nothing means it has climbed
// onto the rim. 'f' is how full the cup is in this direction from the middle,
// which decides where it crosses. 'tilt' is the height of the surface against
// this bit of wall, which decides how far it draws back.
float shore(float f, float tilt, float wobble) {
  float gone = 1.0 - uLevel;
  float rest = FLOOR * gone * (1.0 - smoothstep(0.0, 0.7, tilt));
  // It starts to draw back gently, so that the line never has a corner in it.
  float away = 0.5 * (sqrt(tilt * tilt + 0.03) - tilt) - 0.0866;
  away *= 34.0 + 250.0 * gone * gone;
  // Short of the brim it never quite reaches the edge of the screen.
  float climb = (RIM - 1.0) * pow(clamp((f - 0.60) / 0.40, 0.0, 1.0), 1.7);
  climb = min(climb + wobble, RIM - 1.0);
  float over = max(f - 1.0, 0.0);
  climb += min(56.0 * over + 1100.0 * over * over, 40.0);
  return rest + away - climb;
}

// How far round the rim a dot is, clockwise from the top. 0 to 1.
float roundRim(vec2 p, vec2 b, float r) {
  vec2 a = abs(p);
  vec2 c = b - r;
  float top = c.x;
  float bend = 1.5708 * r;
  float quarter = top + bend + c.y;
  float along;
  if (a.x <= c.x && a.y > c.y) along = a.x;
  else if (a.y <= c.y) along = top + bend + c.y - a.y;
  else along = top + atan(a.x - c.x, a.y - c.y) * r;
  float whole;
  if (p.x >= 0.0) whole = p.y >= 0.0 ? along : 2.0 * quarter - along;
  else whole = p.y < 0.0 ? 2.0 * quarter + along : 4.0 * quarter - along;
  return whole / (4.0 * quarter);
}

// The empty cup: glazed rim, blue line, inside wall and floor.
vec3 china(vec2 p, float inside, vec2 outward) {
  vec3 enamel = hex(vec3(1.0, 0.992, 0.965));
  vec3 light = normalize(LIGHT);
  float facing = dot(outward, normalize(LIGHT.xy)); // 1 where the window is behind this wall
  if (inside < 0.0) {
    float across = clamp((inside + RIM) / RIM, 0.0, 1.0); // 0 outside, 1 inside
    float bend = cos(3.14159 * across);
    vec3 n = normalize(vec3(outward * bend * 0.85, 1.0));
    float lit = max(dot(n, light), 0.0);
    vec3 c = enamel * (0.70 + 0.34 * lit);
    float soft = 0.75 / uScale + 0.35;
    // The ring that counts down.
    if (uRing >= 0.0) {
      float band = smoothstep(2.6 + soft, 2.6 - soft, abs(inside + 9.6));
      float at = roundRim(p, 0.5 * uSize - 4.4, CORNER + 9.6);
      float left = smoothstep(uRing + 0.0008, uRing - 0.0008, at);
      c = mix(c, hex(vec3(0.784, 0.157, 0.122)) * (0.78 + 0.3 * lit), band * left);
    }
    float line = smoothstep(1.35 + soft, 1.35 - soft, abs(inside + 3.7));
    c = mix(c, hex(vec3(0.118, 0.298, 0.561)) * (0.75 + 0.35 * lit), line);
    // The glaze catches the window.
    vec3 halfway = normalize(light + vec3(0, 0, 1));
    c += 0.30 * pow(max(dot(n, halfway), 0.0), 90.0);
    c *= 1.0 - 0.22 * smoothstep(-1.6, 0.0, inside);
    return c;
  }
  // Going down the wall, which faces the light on one side only.
  float down = smoothstep(0.0, FLOOR, inside);
  vec3 wall = normalize(vec3(-outward * 0.95 * (1.0 - down), 0.42 + down));
  float lit = max(dot(wall, light), 0.0);
  float dim = mix(0.98, 0.80, smoothstep(0.0, FLOOR * 0.75, inside));
  dim = mix(dim, 0.92, smoothstep(FLOOR * 0.75, FLOOR * 1.7, inside));
  vec3 c = enamel * vec3(1.0, 0.965, 0.905) * dim * (0.70 + 0.38 * lit);
  // The rim shades the wall beneath it.
  c *= 1.0 - 0.36 * exp(-inside / 6.0) * (0.55 + 0.45 * facing);
  c += 0.14 * exp(-pow((inside - 1.6) / 1.2, 2.0)) * max(-facing, 0.0);
  return c;
}

// How much light gets lost in the drink, from a wet film to the deepest part.
vec3 soak(float depth) {
  vec3 a = mix(vec3(0.0), uEdge, smoothstep(0.0, 0.24, depth));
  a = mix(a, uMiddle, smoothstep(0.14, 0.86, depth));
  return mix(a, uShadow, smoothstep(0.86, 1.55, depth));
}

// A window seen in the tea, two panes across and three down. 0 to 1. Not four
// panes, because four wavy ones look like the Windows logo.
float window(vec2 p) {
  vec2 q = p - vec2(-0.235 * uSize.x, 0.13 * uSize.y);
  q = mat2(0.985, 0.17, -0.17, 0.985) * q;
  q.x -= q.y * 0.10;
  float row = clamp(round(q.y / 50.0), -1.0, 1.0);
  vec2 pane = abs(vec2(abs(q.x) - 24.5, q.y - 50.0 * row)) - vec2(20.0, 20.5);
  float corner = length(max(pane + 4.0, 0.0)) + min(max(pane.x + 4.0, pane.y + 4.0), 0.0) - 4.0;
  return smoothstep(3.6, -4.4, corner) * (0.62 + 0.38 * smoothstep(-85.0, 85.0, q.y));
}

void main() {
  vec2 p = gl_FragCoord.xy / uScale - 0.5 * uSize;
  vec2 b = 0.5 * uSize - RIM;
  vec3 here = where(p, b);
  vec2 outward = here.xy;
  float inside = here.z;
  // The direction of the nearest bit of rim, seen from the middle of the cup.
  vec2 rimAt = p + outward * inside;
  vec2 u = rimAt / max(length(rimAt), 1.0);
  vec2 lean = uSlope / uHold;
  float f = dot(lean, u);
  float tilt = dot(lean, p / b);

  // The tea trembles as it nears the brim.
  float bearing = atan(u.y, u.x);
  float shiver = smoothstep(0.66, 0.98, f);
  float wobble = shiver * (1.1 * sin(bearing * 23.0 + uTime * 31.0)
                         + 0.8 * sin(bearing * 37.0 - uTime * 43.0));
  float edge = inside - shore(f, tilt, wobble);

  // The very first tea runs across the floor of the cup before it rises.
  if (uSpread >= 0.0) {
    vec2 away = (p - uStream.xy) * vec2(1.0, 0.82);
    float ray = atan(away.y, away.x);
    vec2 turned = vec2(cos(ray), sin(ray));
    float ragged = 0.30 * (noise(turned * 1.1 + vec2(9.0, uTime * 0.6)) - 0.5)
                 + 0.12 * (noise(turned * 2.3 + vec2(30.0, uTime)) - 0.5);
    float run = uSpread * (1.0 + ragged) - length(away);
    float blend = clamp(0.5 + 0.5 * (run - edge) / 42.0, 0.0, 1.0);
    edge = mix(run, edge, blend) - 42.0 * blend * (1.0 - blend);
  }

  vec3 under = china(p, inside, outward);
  vec3 c = under;
  float wetCup = uLevel > 0.0 ? 1.0 : 0.0;
  float isTea = wetCup * smoothstep(-0.55, 0.55, edge);

  // What tea leaves behind on china: on the wall as it draws back, and on the
  // rim where it went over.
  float film = 0.055 * exp(min(edge, 0.0) / 9.0) * step(0.0, inside) * wetCup;
  float overThere = smoothstep(0.80, 0.985, dot(u, uWet.xy)) * uWet.z;
  film += overThere * 0.11 * smoothstep(-RIM - 2.0, -2.0, inside + 6.0 * noise(p * 0.12)) * step(inside, 1.0);
  c *= exp(-soak(film));

  // Tea shades the china just beyond it, and warms the wall above.
  c *= 1.0 - 0.26 * exp(min(edge, 0.0) / 2.6) * wetCup;
  c *= mix(vec3(1.0), vec3(1.0, 0.86, 0.68), 0.55 * exp(min(edge, 0.0) / 15.0) * step(0.0, inside) * wetCup);

  if (isTea > 0.0) {
    vec2 q = p / (0.5 * uSize);
    float middle = dot(q, q);

    vec2 bend = vec2(0.0);  // slope of the small waves
    float crest = 0.0;      // their height
    for (int i = 0; i < ${RIPPLES}; i++) {
      vec4 r = uRipples[i];
      if (r.w <= 0.0) continue;
      vec2 v = p - r.xy;
      float far = length(v) + 0.01;
      float front = 6.0 + 165.0 * r.z;
      float behind = far - front;
      float wide = 16.0 + 24.0 * r.z;
      float size = r.w * exp(-behind * behind / (wide * wide)) * exp(-r.z * 1.8)
                 / sqrt(1.0 + front / 45.0) * smoothstep(0.0, 9.0, far);
      float phase = behind * (0.235 - 0.05 * min(r.z, 1.5));
      bend += v / far * size * cos(phase) * 0.42;
      crest += size * sin(phase) * 0.6;
    }

    // Choppy little waves.
    float chop = 0.010 + 0.095 * uChop;
    vec2 wander = vec2(noise(p * 0.011 + uTime * 0.21), noise(p * 0.011 - uTime * 0.19 + 7.0)) - 0.5;
    vec2 pp = p + wander * 60.0;
    for (int i = 0; i < 5; i++) {
      float k = float(i);
      float turn = 0.6 + k * 1.31;
      vec2 way = vec2(cos(turn), sin(turn));
      float fine = 0.030 + 0.0135 * k;
      float phase = dot(pp, way) * fine + uTime * (2.3 + 1.55 * k) * (mod(k, 2.0) < 0.5 ? 1.0 : -1.0);
      bend += way * cos(phase) * chop / (1.0 + 0.35 * k);
      crest += sin(phase) * chop * 0.9;
    }

    // The whole surface leans, and flattens off towards the walls.
    vec2 whole = uSlope * (1.0 - 0.22 * min(middle, 1.6));

    // At the shore it curls: down to the china where it is brim-full or
    // bulging, up the wall where it has drawn back.
    float bulge = smoothstep(-0.10, 0.95, max(f, tilt * 0.6)) * smoothstep(0.75, 1.0, uLevel + 0.35 * max(f, 0.0));
    bulge = max(bulge, 0.42 * smoothstep(0.93, 1.0, uLevel) * smoothstep(-0.25, 0.0, tilt));
    float reach = mix(3.6, 15.0, smoothstep(0.40, 1.0, f));
    float curl = exp(-max(edge, 0.0) / reach);
    vec2 atShore = -outward * curl * mix(-0.42, 1.0, bulge);

    // Where it runs over, the surface dips towards the rim in one smooth lip and
    // slides out through it in long streaks, quicker as it goes.
    float lip = 0.0;
    float through = 0.0;                               // 0 where it starts, 1 at the rim
    float streaks = 0.0;
    vec2 streakSlope = vec2(0.0);
    if (uLipSize.y > 0.0) {
      vec2 v = p - uLip.xy;
      vec2 side = vec2(-uLip.w, uLip.z);
      float along = dot(v, side);
      float in2 = -dot(v, uLip.zw);
      in2 = 0.5 * (in2 + sqrt(in2 * in2 + 500.0));     // eases off, so nothing kinks at the rim
      through = clamp(1.0 - length(vec2(along / uLipSize.x, (in2 - 8.0) / uLipSize.y)), 0.0, 1.0);
      lip = through * through * (3.0 - 2.0 * through);
      float fan = along / (1.0 + in2 * 0.007);         // drawn in from either side
      fan += 5.0 * (noise(vec2(along * 0.02, in2 * 0.02 + uTime * 2.0)) - 0.5);
      streaks = noise(vec2(fan * 0.062 + 3.0, in2 * 0.011 + uTime * 2.1))
              + 0.5 * noise(vec2(fan * 0.170, in2 * 0.019 + uTime * 3.7)) - 0.75;
      atShore += -uLip.zw * lip * 0.42;
      streakSlope = side * streaks * lip * 0.55;
    }

    vec2 slope = atShore + streakSlope + bend;
    vec3 n = normalize(vec3(-slope - whole * 0.5, 1.0));
    vec3 near = normalize(vec3(-slope, 1.0));          // the same without the lean

    // How deep it is here: a lip of gold at the shore, dark in the middle.
    float full = 0.14 + 0.86 * pow(uLevel, 0.8);
    // Well away from the walls it no longer matters which of them is nearest.
    float inwards = mix(edge, inside, smoothstep(30.0, 95.0, inside));
    float depth = 0.20 * smoothstep(-1.5, 4.0, edge) * mix(0.62, 1.0, uLevel)
                + 0.80 * (1.0 - exp(-max(inwards - 1.0, 0.0) / 46.0)) * full;
    depth = min(depth, 0.24 + 0.012 * max(inside + 8.0, 0.0) + 0.0004 * pow(max(inside + 8.0, 0.0), 2.0));
    float wide = smoothstep(0.0, 70.0, edge) * uLevel;
    depth += 0.30 * tilt * wide;
    depth += 0.16 * (1.0 - min(middle, 1.0)) * wide;
    vec2 drift = p * vec2(0.0046, 0.0036) + wander * 0.4 + uSlope * 1.4;
    depth += (noise(drift + uTime * 0.045) - 0.5) * 0.17 * wide;
    depth = mix(depth, 0.36 - 0.16 * streaks, lip * 0.72);
    depth = max(depth, 0.03);

    // Shallow tea shows the china under it, lines and all.
    vec3 clean = hex(vec3(1.0, 0.985, 0.95));
    vec3 body = mix(under, clean, smoothstep(0.10, 0.60, depth)) * exp(-soak(depth));

    // Light gathers under each crest and thins out in the troughs.
    body *= 1.0 + clamp(crest, -0.30, 0.55);
    vec3 light = normalize(LIGHT);
    body *= 1.0 + 0.50 * (dot(n, light) - light.z);
    body *= 1.08 - 0.13 * dot(q, vec2(0.45, -0.55));

    // The window slides across as the phone tilts, and breaks up on the waves.
    vec2 seen = p - whole * 390.0 - (atShore * 0.5 + streakSlope * 0.3 + bend) * 330.0;
    vec2 off = seen - vec2(-0.235 * uSize.x, 0.13 * uSize.y);
    body *= 1.0 + 0.22 * exp(-dot(off, off) / 60000.0);
    float dark = smoothstep(1.2, 3.0, uMiddle.r);      // coffee, not tea
    body += mix(vec3(0.25, 0.23, 0.178), vec3(0.215, 0.180, 0.135), dark) * window(seen) * (1.0 - 0.7 * lip);

    // Steep parts catch the light: the shore, the bulge, the lip and its streaks.
    // The lean of the whole surface does not count, or all of it would shine.
    float steep = smoothstep(0.004, 0.09, 1.0 - near.z);
    vec3 halfway = normalize(light + vec3(0.0, 0.0, 1.0));
    float key = pow(max(dot(near, halfway), 0.0), 60.0);
    vec3 other = normalize(normalize(vec3(0.55, -0.45, 0.70)) + vec3(0.0, 0.0, 1.0));
    float fill = pow(max(dot(near, other), 0.0), 60.0);
    body += WARM * (key * 0.50 + fill * 0.26) * steep;

    // It gleams where it turns over the brink, but only here and there, and the
    // streaks shine as they go. Past the brink it curls away into shade.
    float brink = exp(-pow((inside - 2.5 + 9.0 * streaks) / 3.4, 2.0)) * lip;
    body += GOLD * brink * (0.05 + 0.38 * smoothstep(-0.15, 0.45, streaks));
    body += GOLD * smoothstep(0.10, 0.60, streaks) * lip * through * 0.24;
    body *= 1.0 - 0.20 * smoothstep(0.05, -0.45, streaks) * lip * through;
    body *= 1.0 - 0.36 * smoothstep(0.0, -RIM, inside) * lip;

    // A thin bright line where tea meets china.
    float line = exp(-pow((edge - 1.1) / 0.8, 2.0));
    float faces = 0.5 - 0.5 * dot(outward, normalize(LIGHT.xy));
    body += GOLD * line * (0.10 + 0.30 * faces) * (0.7 + 0.8 * bulge);
    c = mix(c, body, isTea);
  }

  for (int i = 0; i < ${BUBBLES}; i++) {
    vec4 k = uBubbles[i];
    if (k.w <= 0.0) continue;
    vec2 v = (p - k.xy) / k.z;
    float far = length(v);
    if (far > 1.6) continue;
    float soft = 0.8 / (k.z * uScale) + 0.08;
    float disc = smoothstep(1.0 + soft, 1.0 - soft, far);
    float skin = smoothstep(0.24, 0.0, abs(far - 0.86)) * disc;
    float shade = smoothstep(1.55, 1.0, far) * (1.0 - disc);
    c *= 1.0 - 0.22 * shade * k.w;
    c = mix(c, c * 1.22 + 0.018, disc * k.w);
    c += vec3(1.0, 0.86, 0.66) * skin * (0.20 + 0.16 * dot(v, vec2(0.6, -0.7))) * k.w;
    float glint = smoothstep(0.34, 0.05, length(v - vec2(-0.36, 0.40)));
    c += vec3(1.0, 0.97, 0.9) * glint * 0.75 * k.w;
  }

  for (int i = 0; i < ${DROPS}; i++) {
    vec4 d = uDrops[i];
    if (d.z <= 0.0) continue;
    vec2 below = p - d.xy - vec2(0.35, -0.45) * d.w;
    c *= 1.0 - 0.30 * smoothstep(d.z * 1.5 + d.w * 0.15, d.z * 0.5, length(below));
    vec2 v = (p - d.xy) / (d.z * (1.0 + d.w * 0.007));
    float far = length(v);
    float disc = smoothstep(1.12, 0.88, far);
    vec3 bead = exp(-soak(0.16 + 0.20 * (1.0 - far * far))) * (0.95 + 0.5 * dot(v, vec2(0.4, -0.5)));
    bead += smoothstep(0.42, 0.10, length(v - vec2(-0.34, 0.38))) * 0.8;
    c = mix(c, bead, disc);
  }

  // The stream comes in from the top edge and falls to where it lands.
  if (uStream.w > 0.0) {
    float top = 0.5 * uSize.y;
    float through = uStream.z;
    float tip = mix(top + 10.0, uStream.y, smoothstep(0.0, 0.10, through));
    float tail = mix(top + 70.0, uStream.y - 12.0, smoothstep(0.76, 0.90, through));
    float down = clamp((top - p.y) / max(top - uStream.y, 1.0), 0.0, 1.0);
    float sway = 2.6 * sin(p.y * 0.021 + uTime * 7.0) + 1.4 * sin(p.y * 0.05 + uTime * 13.0);
    float x = p.x - uStream.x - 26.0 * (1.0 - down) * (1.0 - down) - sway * down;
    float wide = mix(11.5, 6.8, sqrt(down)) * (0.93 + 0.14 * noise(vec2(p.y * 0.035 + uTime * 9.0, 3.0)));
    wide *= smoothstep(tip - 4.0, tip + 26.0, p.y) * smoothstep(tail + 2.0, tail - 40.0, p.y);
    float body = smoothstep(wide + 0.7, wide - 0.7, abs(x)) * step(0.4, wide);
    float across = clamp(x / max(wide, 0.5), -1.0, 1.0);
    float dark = smoothstep(wide + 11.0, wide - 4.0, abs(x - 9.0)) * step(0.4, wide);
    c *= 1.0 - 0.26 * dark * (1.0 - body);
    vec3 pour = exp(-soak(0.20 + 0.26 * sqrt(1.0 - across * across) + 0.26 * across * across));
    float shine = exp(-pow((across + 0.38) / 0.17, 2.0));
    float blobs = 0.55 + 0.75 * noise(vec2(p.y * 0.03 + uTime * 10.0, 9.0));
    pour += WARM * shine * 0.55 * blobs;
    pour += vec3(1.0, 0.80, 0.52) * 0.22 * exp(-pow((across - 0.72) / 0.14, 2.0));
    c = mix(c, pour, body);

    // Froth where it lands: bubbles of all sizes that swell, drift out and pop.
    float landed = smoothstep(0.08, 0.14, through) * smoothstep(0.99, 0.80, through);
    vec2 v = p - uStream.xy;
    float far = length(v);
    float reach = 26.0 + 16.0 * noise(v / max(far, 1.0) * 1.7 + vec2(uTime * 3.0, 4.0));
    float froth = landed * smoothstep(reach, reach * 0.30, far);
    if (froth > 0.0) {
      float skins = 0.0;
      float filled = 0.0;
      for (int layer = 0; layer < 2; layer++) {
        float size = layer == 0 ? 8.5 : 4.6;
        vec2 cell = v / size + float(layer) * 7.3;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 g = floor(cell) + vec2(i, j);
          float seed = hash(g + float(layer) * 31.0);
          float life = uTime * (2.6 + 3.4 * seed) + seed * 9.0;
          float beat = floor(life);
          float age = life - beat;
          vec2 at = g + 0.5 + 0.8 * (vec2(hash(g + beat), hash(g.yx - beat)) - 0.5)
                  + normalize(v + 0.01) * age * 0.35;
          float r = (0.22 + 0.42 * hash(g - beat * 3.0)) * sin(3.14159 * age);
          float d = length(cell - at);
          filled = max(filled, smoothstep(r + 0.08, r - 0.10, d));
          skins = max(skins, smoothstep(0.17, 0.0, abs(d - r + 0.05)) * smoothstep(0.08, 0.25, r));
        }
      }
      float churn = noise(v * 0.16 + vec2(uTime * 5.0, -uTime * 4.0));
      vec3 foam = exp(-soak(0.17 + 0.10 * churn - 0.06 * filled)) * (0.82 + 0.22 * churn);
      foam += WARM * skins * 0.20;
      c = mix(c, foam, froth * 0.78);
    }
  }

  // A touch of grain hides the steps between one brown and the next.
  c = pow(max(c, 0.0), vec3(1.0 / 2.2));
  c += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 200.0;
  colour = vec4(c, 1.0);
}`;

// "#D0904F" as the share of light it soaks up, on a scale where layers add.
const soaks = (hex) => [1, 3, 5].map((i) => -Math.log((parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2));

export class Tea {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false,
      powerPreference: 'high-performance',
    });
    this.gl = gl;
    this.works = !!gl;
    if (!gl) return;
    this.sharp = new Sharpness();
    this.ripples = new Float32Array(RIPPLES * 4);
    this.bubbles = new Float32Array(BUBBLES * 4);
    this.drops = new Float32Array(DROPS * 4);
    this.build();
    // Safari may take the graphics chip away while the page is in the background.
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.program = null; });
    canvas.addEventListener('webglcontextrestored', () => this.build());
  }

  build() {
    const { gl } = this;
    const part = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new Error(gl.getShaderInfoLog(shader));
      }
      return shader;
    };
    const program = gl.createProgram();
    gl.attachShader(program, part(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, part(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.bindAttribLocation(program, 0, 'at');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getProgramInfoLog(program));
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.places = new Map();
    this.program = program;
  }

  place(name) {
    if (!this.places.has(name)) this.places.set(name, this.gl.getUniformLocation(this.program, name));
    return this.places.get(name);
  }

  // Match the canvas to its size on the page.
  fit(width, height) {
    const scale = Math.min(globalThis.devicePixelRatio || 1, this.sharp.most);
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  draw(picture, ring = -1) {
    const { gl } = this;
    if (!gl || !this.program || gl.isContextLost()) return;
    this.fit(picture.width, picture.height);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);

    const one = (name, n) => gl.uniform1f(this.place(name), n);
    const two = (name, x, y) => gl.uniform2f(this.place(name), x, y);
    const four = (name, list) => gl.uniform4fv(this.place(name), list);

    two('uSize', picture.width, picture.height);
    one('uScale', this.canvas.width / picture.width);
    one('uTime', picture.time % 3600);
    two('uSlope', picture.slope.x, picture.slope.y);
    one('uHold', picture.hold);
    one('uLevel', picture.level);
    one('uChop', picture.chop);
    one('uFlow', picture.flow);
    one('uRing', ring);

    const lip = picture.lip;
    gl.uniform4f(this.place('uLip'), lip.x, lip.y, lip.nx, lip.ny);
    two('uLipSize', lip.along, lip.back);

    const inks = picture.inks ?? DRINKS[picture.drink];
    gl.uniform3fv(this.place('uEdge'), soaks(inks.edge));
    gl.uniform3fv(this.place('uMiddle'), soaks(inks.middle));
    gl.uniform3fv(this.place('uShadow'), soaks(inks.shadow));
    gl.uniform3f(this.place('uWet'), picture.wet.x, picture.wet.y, picture.wet.size);

    this.ripples.fill(0);
    picture.ripples.forEach((r, i) => this.ripples.set([r.x, r.y, r.age, r.size], i * 4));
    four('uRipples', this.ripples);
    this.bubbles.fill(0);
    picture.bubbles.forEach((b, i) => {
      const solid = Math.min(1, b.age * 3, (b.life - b.age) * 6);
      this.bubbles.set([b.x, b.y, b.size, Math.max(0, solid)], i * 4);
    });
    four('uBubbles', this.bubbles);
    this.drops.fill(0);
    picture.drops.forEach((d, i) => this.drops.set([d.x, d.y, d.size, Math.max(0, d.up)], i * 4));
    four('uDrops', this.drops);

    const s = picture.stream;
    gl.uniform4f(this.place('uStream'), s ? s.x : 0, s ? s.y : 0, s ? s.age / s.seconds : 0, s ? 1 : 0);
    const run = s && s.wasEmpty ? (s.age / s.seconds - 0.1) / 0.42 : 2;
    one('uSpread', run < 1 ? Math.max(0, run) ** 0.75 * picture.height * 0.95 : -1);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
