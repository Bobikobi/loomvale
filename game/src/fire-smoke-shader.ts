import baked from './fire-smoke-textures.txt?raw';

// The parcel waves and texture offsets wrap together.
export const SMOKE_LOOP = 3.15 * 25;
export const SHEET_WIDTH = 128, SHEET_HEIGHT = 256, WARP_SIZE = 64;

/** A periodic greyscale sheet and two warp channels baked by the offline proof. */
export function smokeTexels(): readonly [Uint8Array, Uint8Array] {
  const bytes = Uint8Array.from(atob(baked), c => c.charCodeAt(0));
  const split = SHEET_WIDTH * SHEET_HEIGHT;
  return [bytes.subarray(0, split), bytes.subarray(split)];
}

export const SMOKE_VS = `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform mat4 uProjectionMatrix;
attribute vec2 inPosition;
attribute vec4 inPlume;
attribute vec3 inAir;
varying vec4 plume;
varying vec3 air; // shear, distance, cover
void main () {
  gl_Position = uProjectionMatrix * vec4(inPosition, 1.0, 1.0);
  plume = inPlume;
  air = inAir;
}
`;

export const SMOKE_FS = `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uSheet;
uniform sampler2D uWarp;
uniform float uTime;
uniform vec4 uAir; // darkness, heat, rain, pigment
uniform float uOpacity;
uniform float uInvLength;
uniform float uCalm;
varying vec4 plume; // across, age, density, feed
varying vec3 air; // shear, distance, cover

float lobe(float x, float width) {
  return 1.0 - smoothstep(0.0, width, abs(x));
}

void main () {
  float u = plume.x, age = plume.y, ink = plume.z, fuel = plume.w;
  float along = air.y * uInvLength;
  float root = 1.0 - smoothstep(0.06, mix(0.38, 0.54, uAir.z), age);
  float birth = (uTime - age) / 78.75;
  // Rolls keep their birth phase as the air rises. The two sides turn at different rates.
  float beat = 6.2831853 * (111.0 * birth + 0.13 * sin(6.2831853 * 49.0 * birth));
  float roll = sin(beat);
  float leftRoll = sin(beat + 1.6 + 1.06 * age);
  float rightRoll = sin(6.2831853 * 93.0 * birth - 0.96 * age + 0.6 * roll);
  float v = -39.0 * birth + 0.11 * age;
  vec2 shift = texture2D(uWarp, vec2(0.5 + u * 0.29, v)).rg - 0.5;
  float grain = texture2D(uSheet, vec2(0.5 + 0.47 * u, v + 0.07 * shift.y)).r - 0.5;
  float x = u + (0.08 * shift.x + 0.07 * grain) * (1.0 - root);

  float curl = (1.0 - root) * smoothstep(0.10, 0.26, along);
  float center = curl * 0.022 * (rightRoll - leftRoll);
  float cross = x - center;
  float shear = air.x;
  float lee = clamp(0.5 + 0.7 * sign(cross) * shear, 0.0, 1.0);
  float rim = mix(0.77 + 0.091 * curl * leftRoll, 0.77 + 0.091 * curl * rightRoll, step(0.0, cross));
  float body = (1.0 - smoothstep(mix(0.23, 0.08, lee), rim, abs(cross)))
    * (1.32 + 0.15 * curl * roll);
  // Shear leaves a thin trace behind the lower edge of a rising roll.
  float wake = smoothstep(0.39, 0.78, abs(shear)) * smoothstep(0.16, 0.34, along)
    * (1.0 - smoothstep(0.54, 0.75, along)) * smoothstep(-0.15, 0.82, sin(beat - 1.2 + age));
  body += 0.25 * wake * lobe(x - sign(shear) * (0.69 + 0.09 * rightRoll), 0.36);
  body = mix(body, (1.39 + 2.40 * uAir.z) * lobe(x, 0.84), root);

  // Old folds drift apart. The ground shows between the soft patches.
  float open = smoothstep(0.598, 0.74, along);
  float gust = smoothstep(0.39, 0.78, abs(shear));
  float gap = 0.725 + 0.019 * gust + 0.014 * sin(6.2831853 * 42.0 * birth + 0.8 * x);
  float thinning = mix(0.10 + 0.39 * uAir.z, 1.0, smoothstep(0.004, 0.132, abs(along - gap)));
  float left = lobe(x + 0.28 + 0.08 * leftRoll, 0.58)
    * (0.47 + 0.19 * leftRoll) * (1.0 - smoothstep(0.755, 0.89, along));
  float right = lobe(x - 0.32 - 0.08 * rightRoll, 0.58)
    * (0.53 + 0.25 * gust + 0.20 * rightRoll) * (1.0 - smoothstep(0.777, 0.90, along));
  float shape = mix(body, left + right, open);
  float pulse = mix(1.0, 0.87 + 0.13 * roll, curl * (1.0 - open));
  if (uCalm > 0.0) {
    float unfold = smoothstep(0.23, 0.57, along);
    float veils = smoothstep(0.44, 0.69, along);
    float bend = unfold * (0.039 * (rightRoll - leftRoll) + 0.12 * shift.x);
    float fold = x - bend;
    float edge = mix(leftRoll, rightRoll, step(0.0, fold));
    float rim = mix(0.63, 0.81 + 0.087 * edge, unfold);
    float stem = (1.0 - smoothstep(0.10, rim, abs(fold))) * (1.39 + 0.20 * curl * roll);
    stem = mix(stem, (1.39 + 2.40 * uAir.z) * lobe(x, 0.76), root);
    // The two sides spread and fade at different ages.
    float reach = mix(0.18, 0.47, veils);
    float spreadX = fold + veils * (0.15 * shift.x + 0.10 * grain);
    float leftFade = 1.0 - smoothstep(0.755 + 0.028 * leftRoll, 0.881, along);
    float rightFade = 1.0 - smoothstep(0.78 + 0.022 * rightRoll, 0.90, along);
    float leftVeil = lobe(spreadX + reach + 0.10 * leftRoll, 0.64)
      * (0.80 + 0.15 * leftRoll + 0.13 * grain) * leftFade;
    float rightVeil = lobe(spreadX - reach - 0.10 * rightRoll, 0.66)
      * (0.87 + 0.16 * rightRoll - 0.12 * grain) * rightFade;
    float looseGap = 0.716 + 0.019 * sin(42.0 * 6.2831853 * birth + 0.74 * spreadX);
    float loose = mix(0.11, 1.0, smoothstep(0.0, 0.115, abs(along - looseGap)));
    shape = mix(shape, mix(stem, leftVeil + rightVeil, veils), uCalm);
    thinning = mix(thinning, loose, uCalm);
    float carry = smoothstep(0.022, 0.10, along) * (1.0 - veils);
    pulse = mix(pulse, mix(1.0, 0.82 + 0.18 * roll, carry), uCalm);
  }
  float density = ink * shape * smoothstep(0.0, 0.15, 1.0 - abs(u));
  float fuelInk = 0.041 + uCalm * 0.045 * (1.0 - smoothstep(0.22, 0.48, along));
  float alpha = mix(0.291 + fuelInk * fuel, 0.18, uAir.z)
    * (1.0 - exp(-density)) * pulse * thinning * air.z * uOpacity;
  float grey = 168.0 - 17.0 * uAir.x + 3.5 * roll - 12.0 * fuel + 78.0 * uAir.w;
  float foot = 1.0 - smoothstep(0.04, 0.31, age);
  vec3 lit = vec3(14.0, 5.0, -5.0) * foot * uAir.y;
  vec3 sky = vec3(-5.0, -2.0, 14.0 + 22.0 * uAir.x) * (1.0 - foot);
  vec3 rgb = vec3(grey) + lit + sky;
  gl_FragColor = vec4(clamp(rgb / 255.0, 0.0, 1.0) * alpha, alpha);
}
`;
