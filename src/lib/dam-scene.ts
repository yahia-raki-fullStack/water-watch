// 3D views of a dam filled to its fill rate, drawn with three.js. Two kinds of scene:
//
//  - a dam's real site: the ground from open elevation data, coloured from Sentinel-2 satellite imagery, the
//    wall's footprint from OpenStreetMap and its type where recorded (see collector/places.ts). Only the lake bed under water at the time of the survey
//    is drawn rather than measured, and heights are stretched by half so valleys read from afar;
//  - an imagined valley, seeded by a name, for the national view and for dams with no known site.
//
// Textures (ground, concrete, rock fill, waves) are generated in code, so there are no image assets to
// license. Runs only in the browser.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Sky } from 'three/addons/objects/Sky.js'
import { Water } from 'three/addons/objects/Water.js'

// ---------- seeded noise ----------

const hashString = (s: string) => {
  let h = 2166136261
  for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619)
  return h >>> 0
}

const makeNoise = (seed: number, period = 0) => {
  const lattice = (x: number, y: number) => {
    if (period) {
      x = ((x % period) + period) % period
      y = ((y % period) + period) % period
    }
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + seed) | 0
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
  }
  const smooth = (t: number) => t * t * (3 - 2 * t)
  const noise = (x: number, y: number) => {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const u = smooth(x - xi)
    const v = smooth(y - yi)
    const a = lattice(xi, yi)
    const b = lattice(xi + 1, yi)
    const c = lattice(xi, yi + 1)
    const d = lattice(xi + 1, yi + 1)
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
  }
  /** Fractal noise in 0..1. With a period, octave i repeats every period * 2^i cells. */
  return (x: number, y: number, octaves = 5) => {
    let sum = 0
    let amp = 0.5
    let norm = 0
    for (let i = 0; i < octaves; i++) {
      sum += amp * noise(x * 2 ** i, y * 2 ** i)
      norm += amp
      amp *= 0.5
    }
    return sum / norm
  }
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// ---------- generated textures ----------

/** Tileable ripple normals for the water surface. */
const waveNormals = () => {
  const size = 256
  const cells = 8
  const fbm = makeNoise(7, cells)
  const height = (x: number, y: number) => fbm((x / size) * cells, (y / size) * cells, 4)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(size, size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (height(x + 1, y) - height(x - 1, y)) * 6
      const dy = (height(x, y + 1) - height(x, y - 1)) * 6
      const len = Math.hypot(dx, dy, 1)
      const i = (y * size + x) * 4
      img.data[i] = ((-dx / len) * 0.5 + 0.5) * 255
      img.data[i + 1] = ((-dy / len) * 0.5 + 0.5) * 255
      img.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  return tex
}

const canvasTexture = (canvas: HTMLCanvasElement, color: boolean) => {
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 8
  if (color) tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

const paint = (size: number, pixel: (x: number, y: number) => [number, number, number]) => {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(size, size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x, y)
      const i = (y * size + x) * 4
      img.data[i] = r * 255
      img.data[i + 1] = g * 255
      img.data[i + 2] = b * 255
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return canvas
}

/**
 * Dry ground, tiling: grit, pebbles and a net of shallow cracks. Returns a colour layer that multiplies
 * the terrain's own colours (close to white on average) and a bump layer for the light to catch.
 */
const groundDetail = (seed: number) => {
  const size = 512
  const fine = makeNoise(seed + 11, 64)
  const coarse = makeNoise(seed + 12, 8)
  // Cracks: cells of a tiling Voronoi pattern; a crack runs where two cells meet.
  const cells = 10
  const rand = (i: number, j: number, k: number) => {
    let h = Math.imul(i * 73856093 ^ j * 19349663 ^ k * 83492791, 2654435761) + seed
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296
  }
  const crack = (x: number, y: number) => {
    const u = (x / size) * cells
    const v = (y / size) * cells
    let d1 = 9
    let d2 = 9
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const ci = Math.floor(u) + i
        const cj = Math.floor(v) + j
        const wi = ((ci % cells) + cells) % cells
        const wj = ((cj % cells) + cells) % cells
        const px = ci + rand(wi, wj, 1)
        const py = cj + rand(wi, wj, 2)
        const d = Math.hypot(u - px, v - py)
        if (d < d1) {
          d2 = d1
          d1 = d
        } else if (d < d2) d2 = d
      }
    }
    return 1 - smoothstep(0, 0.05, d2 - d1)
  }
  const height = new Float32Array(size * size)
  const color = paint(size, (x, y) => {
    const g = fine(x / 8, y / 8, 3)
    const c = coarse(x / 64, y / 64, 3)
    const pebble = smoothstep(0.68, 0.74, fine(x / 5 + 31, y / 5, 2))
    const cr = crack(x, y) * smoothstep(0.35, 0.6, c)
    height[y * size + x] = 0.5 + (g - 0.5) * 0.5 + pebble * 0.35 - cr * 0.45
    const v = 0.9 + (g - 0.5) * 0.22 + (c - 0.5) * 0.14 + pebble * 0.1 - cr * 0.3
    return [v * 1.0, v * 0.97, v * 0.93]
  })
  const bump = paint(size, (x, y) => {
    const v = height[y * size + x]!
    return [v, v, v]
  })
  return { map: canvasTexture(color, true), bump: canvasTexture(bump, false) }
}

/**
 * Dam concrete, tiling: formwork panels of slightly different shades, recessed joints between pours and
 * panels, the rows of small tie holes left by the formwork, pitting, and pale lime streaks under joints.
 * Returns a colour layer and a bump layer.
 */
const concrete = (seed: number) => {
  const size = 512
  const panelW = 128
  const panelH = 64
  const fbm = makeNoise(seed + 3, 16)
  const tone = (px: number, py: number) => {
    const h = Math.imul(px * 92821 + py * 68917 + seed, 2654435761) >>> 0
    return (h % 1000) / 1000 - 0.5
  }
  const height = new Float32Array(size * size)
  const color = paint(size, (x, y) => {
    const px = Math.floor(x / panelW)
    const py = Math.floor(y / panelH)
    const lx = x % panelW
    const ly = y % panelH
    // Joints are faint: a slight line where one pour met the next, fainter still between panels.
    const liftJoint = ly < 2
    const panelJoint = lx < 1
    const hx = (lx - 16) % 32
    const tie = (ly === 16 || ly === 48) && hx === 0
    const pit = fbm(x / 2.5, y / 2.5, 2) > 0.76
    // Mottling and stains run across panels, so the face reads as one cast surface, not tiles.
    const mottled = (fbm(x / 48, y / 48, 4) - 0.5) * 0.2 + (fbm(x / 9, y / 9, 3) - 0.5) * 0.06
    // Rain stains: dark streaks running down from the crest, strongest near the top of the tile.
    const streak = fbm(x / 7, 0.5, 3)
    const stain = Math.max(0, streak - 0.58) * 0.55 * (0.6 + 0.4 * fbm(x / 7, y / 60, 2))
    // Lime: a few pale runs below lift joints.
    const lime = fbm(x / 5, 7.3, 2) > 0.74 && ly < 22 ? (1 - ly / 22) * 0.09 : 0
    let v = 0.7 + tone(px, py) * 0.03 + mottled - stain + lime
    let h = 0.6 + mottled * 0.8
    if (liftJoint) {
      v -= 0.07
      h = 0.4
    } else if (panelJoint) {
      v -= 0.03
      h = 0.5
    }
    if (tie) {
      v -= 0.14
      h = 0.35
    }
    if (pit) {
      v -= 0.05
      h -= 0.12
    }
    height[y * size + x] = h
    return [v * 1.0, v * 0.95, v * 0.86]
  })
  const bump = paint(size, (x, y) => {
    const v = height[y * size + x]!
    return [v, v, v]
  })
  return { map: canvasTexture(color, true), bump: canvasTexture(bump, false) }
}

/**
 * Rock fill on the faces of an embankment dam: packed angular stones with dark gaps between them.
 * Returns a colour layer and a bump layer.
 */
const riprap = (seed: number) => {
  const size = 512
  const cells = 24
  const rand = (i: number, j: number, k: number) => {
    let h = Math.imul((i * 73856093) ^ (j * 19349663) ^ (k * 83492791), 2654435761) + seed
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296
  }
  const fine = makeNoise(seed + 5, 64)
  const height = new Float32Array(size * size)
  const color = paint(size, (x, y) => {
    const u = (x / size) * cells
    const v = (y / size) * cells
    let d1 = 9
    let d2 = 9
    let tone = 0
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const ci = Math.floor(u) + i
        const cj = Math.floor(v) + j
        const wi = ((ci % cells) + cells) % cells
        const wj = ((cj % cells) + cells) % cells
        const d = Math.hypot(u - ci - rand(wi, wj, 1), v - cj - rand(wi, wj, 2))
        if (d < d1) {
          d2 = d1
          d1 = d
          tone = rand(wi, wj, 3)
        } else if (d < d2) d2 = d
      }
    }
    const edge = smoothstep(0.02, 0.16, d2 - d1)
    const grain = (fine(x / 3, y / 3, 3) - 0.5) * 0.12
    height[y * size + x] = edge * (0.6 + 0.4 * (1 - d1))
    const val = (0.56 + tone * 0.24 + grain) * (0.6 + 0.4 * edge)
    return [val * 1.02, val * 0.98, val * 0.92]
  })
  const bump = paint(size, (x, y) => {
    const v = height[y * size + x]!
    return [v, v, v]
  })
  return { map: canvasTexture(color, true), bump: canvasTexture(bump, false) }
}

// ---------- shared stage: renderer, sky, sun, water, ground material, camera and loop ----------

export type Kind = 'embankment' | 'gravity' | 'arch'

/** A dam's real site, as written by collector/places.ts (see data/places/sites.json). */
export type Site = {
  kind: Kind
  widthM: number | null
  closed: boolean
  footprint: [number, number][]
  upstream: [number, number]
  size: number
  n: number
  min: number
  crest: number
  full: number
  curve: [number, number][]
  /** The emblem and motto in white stones on the downstream face, where a photo shows them. */
  marking?: { source: string } | null
  /** Where that photo was taken from, in degrees round from straight downstream and down from overhead. */
  view?: number | null
  polar?: number | null
  /** The lake's and the hills' colours, sampled from that photo (#rrggbb). */
  water?: string | null
  land?: string | null
  /** How far back that photo was taken, as a multiple of the usual camera distance. */
  distance?: number | null
  /** The downstream face is built as steps, as a photo of the dam shows. */
  stepped?: boolean | null
  /** The concrete's colour, sampled from that photo (#rrggbb), where it has one of its own. */
  wall?: string | null
}

export type DamSceneOptions = {
  /** Fill rate in percent, 0 to 100. */
  rate: number
  /** Any text; the same seed always gives the same valley and the same stone patterns. */
  seed: string
  /** False when the visitor asks for reduced motion: no camera sway, waves still. */
  motion: boolean
  /** The real site, with the addresses of its terrain and satellite images. Without it, an imagined valley is drawn. */
  site?: { data: Site; terrain: string; imagery: string }
}

type Stage = {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  light: THREE.DirectionalLight
  sun: THREE.Vector3
  dispose: () => void
}

const makeStage = (canvas: HTMLCanvasElement, sunAzimuth: number): Stage => {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.56
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(42, 16 / 10, 1, 6000)

  const sky = new Sky()
  sky.scale.setScalar(10000)
  const su = sky.material.uniforms
  // A dry, dusty sky: pale and hazy toward the horizon rather than deep blue.
  su['turbidity']!.value = 3.5
  su['rayleigh']!.value = 1.8
  su['mieCoefficient']!.value = 0.004
  su['mieDirectionalG']!.value = 0.8
  const sun = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(52), sunAzimuth)
  su['sunPosition']!.value.copy(sun)
  scene.add(sky)

  const pmrem = new THREE.PMREMGenerator(renderer)
  const skyScene = new THREE.Scene()
  skyScene.add(sky.clone())
  const env = pmrem.fromScene(skyScene).texture
  scene.environment = env
  // The sky is very bright as light; a quarter of it is enough fill without washing out the colours.
  scene.environmentIntensity = 0.25

  const light = new THREE.DirectionalLight(0xffeed6, 2.4)
  light.position.copy(sun).multiplyScalar(300)
  light.castShadow = true
  light.shadow.mapSize.set(2048, 2048)
  light.shadow.camera.left = -200
  light.shadow.camera.right = 200
  light.shadow.camera.top = 200
  light.shadow.camera.bottom = -200
  light.shadow.camera.far = 900
  light.shadow.bias = -0.0005
  light.shadow.normalBias = 0.6
  scene.add(light)
  scene.add(light.target)
  scene.add(new THREE.HemisphereLight(0xe3e6e2, 0x6b5a44, 0.35))

  return {
    renderer,
    scene,
    camera,
    light,
    sun,
    dispose: () => {
      pmrem.dispose()
      env.dispose()
      renderer.dispose()
    },
  }
}

/** Reservoir water. The geometry lies in its own XY plane; the mesh is turned flat and raised to `level`. */
const makeWater = (geometry: THREE.BufferGeometry, sun: THREE.Vector3, level: number, tint: string | null = null) => {
  // The lake's own colour where a photo gives it, otherwise the milky blue-grey of silty reservoirs.
  const lake = tint ? new THREE.Color(tint) : new THREE.Color().setRGB(0.4, 0.53, 0.56)
  const water = new Water(geometry, {
    textureWidth: 1024,
    textureHeight: 1024,
    waterNormals: waveNormals(),
    sunDirection: sun.clone(),
    sunColor: 0xfff3e0,
    waterColor: lake.clone().multiplyScalar(0.7),
    distortionScale: 0.35,
    fog: true,
  })
  // The stock shader mirrors the bright horizon at full strength, which reads as ice; soften it.
  water.material.fragmentShader = water.material.fragmentShader.replace(
    /vec3 reflectionSample = vec3\( texture2D\( mirrorSampler, mirrorCoord\.xy \/ mirrorCoord\.w \+ distortion \) \);/,
    'vec3 reflectionSample = vec3( texture2D( mirrorSampler, mirrorCoord.xy / mirrorCoord.w + distortion ) ) * 0.72;',
  )
  // Without a photo, the milky blue-grey of silty reservoirs.
  water.material.fragmentShader = water.material.fragmentShader.replace(
    'vec3 outgoingLight = albedo;',
    tint
      ? // The photo's colour, brightened and darkened by the ripples and the sky they reflect. Lifted to make up
        // for the scene's exposure (0.56), so it reads on screen as it does in the photo.
        `vec3 lakeTint = vec3( ${lake.r.toFixed(3)}, ${lake.g.toFixed(3)}, ${lake.b.toFixed(3)} ) * 1.45;
        float shine = clamp( dot( albedo, vec3( 0.3, 0.59, 0.11 ) ), 0.0, 1.5 );
        vec3 outgoingLight = mix( lakeTint * ( 0.6 + 0.7 * shine ), albedo, 0.2 );`
      : 'vec3 outgoingLight = mix( albedo, vec3( 0.40, 0.53, 0.56 ), 0.32 );',  )
  water.rotation.x = -Math.PI / 2
  water.position.y = level
  water.material.uniforms['size']!.value = 3.5
  return water
}

/**
 * Ground: vertex colours times a triplanar grit texture, with rock bands on steep faces. `ring` adds the
 * bleached band the falling water leaves on the reservoir's banks, between the level and the full level.
 */
/** The grit's relief tiled every 15 units, for ground whose colour map spans the whole square once. */
const rockRelief = (bump: THREE.Texture) => {
  const t = bump.clone()
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(WORLD / 15, WORLD / 15)
  t.needsUpdate = true
  return t
}

const groundMaterial = (
  seed: number,
  ring: { level: number; full: number } | null,
  picture: THREE.Texture | null = null,
  grade: { hue: THREE.Color; scale: number } | null = null,
) => {
  const soil = groundDetail(seed)
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: !picture,
    map: picture ?? soil.map,
    bumpMap: picture ? rockRelief(soil.bump) : soil.bump,
    bumpScale: picture ? 2.4 : 2,
    roughness: 0.95,
    metalness: 0,
    envMapIntensity: 0.45,
  })
  const uniforms = {
    uLevel: { value: ring?.level ?? 0 },
    uFull: { value: ring ? ring.full : -1e9 },
    uDetail: { value: soil.map },
    uHue: { value: grade?.hue ?? new THREE.Color(1, 1, 1) },
    uScale: { value: grade?.scale ?? 1 },
  }
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float basin;\nvarying vec3 vWorld;\nvarying vec3 vNormalW;\nvarying float vUp;\nvarying float vBasin;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvNormalW = normalize(objectNormal);\nvUp = objectNormal.y;\nvBasin = basin;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;\nvarying vec3 vNormalW;\nvarying float vUp;\nvarying float vBasin;\nuniform float uLevel;\nuniform float uFull;\nuniform sampler2D uDetail;\nuniform vec3 uHue;\nuniform float uScale;')
      // Triplanar: the ground detail is projected from above and from both sides and blended by slope,
      // so cliffs get the same grain as flat ground instead of a smear.
      .replace(
        '#include <map_fragment>',
        `vec3 tw = pow(abs(normalize(vNormalW)), vec3(4.0));
        tw /= (tw.x + tw.y + tw.z);
        vec3 tp = vWorld / 15.0;
        vec4 triplanar = texture2D(uDetail, tp.zy) * tw.x + texture2D(uDetail, tp.xz) * tw.y + texture2D(uDetail, tp.xy) * tw.z;
        float veg = 0.0;
        ${picture ? `diffuseColor *= texture2D(map, vMapUv);
        // Woodland shows from space as dark olive: dark, and no redder than it is green.
        float rawLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        veg = smoothstep(0.1, 0.045, rawLum) * (1.0 - smoothstep(0.02, 0.06, diffuseColor.r - diffuseColor.g));
        // The mosaic is processed to stand out from space: far more orange than the ground looks from a hill
        // nearby. Take about half the colour out of the orange ground, toward dusty grey-tan; green land keeps
        // most of its colour.
        float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        float warm = smoothstep(0.01, 0.08, diffuseColor.r - diffuseColor.g);
        ${grade ? 'diffuseColor.rgb = mix(diffuseColor.rgb, lum * uHue, 0.62) * uScale; // the hue of the hills in the photo of the dam' : 'diffuseColor.rgb = mix(vec3(lum) * vec3(1.04, 1.0, 0.94), diffuseColor.rgb, mix(0.85, 0.5, warm));'}
        // Seen from space the ground is 8 m a pixel; the grit adds texture close up without changing its colour.
        diffuseColor.rgb *= mix(vec3(1.0), triplanar.rgb * 1.12, 0.45);` : 'diffuseColor *= triplanar;'}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Rock layers: on steep faces, bands of lighter and darker stone that wander a little.
        float steep = smoothstep(0.88, 0.6, vUp);
        float wander = sin(vWorld.x * 0.07) * 1.6 + sin(vWorld.z * 0.05 + 1.3) * 1.6;
        float band = sin(vWorld.y * 1.25 + wander);
        float fineBand = sin(vWorld.y * 4.1 + wander * 2.0);
        diffuseColor.rgb *= mix(1.0, ${picture ? '0.92 + 0.05 * smoothstep(-0.5, 0.5, band) + 0.02 * fineBand' : '0.82 + 0.14 * smoothstep(-0.5, 0.5, band) + 0.06 * fineBand'}, steep);
        // Scrub: dark clumps of argan and spurge scattered over the dry slopes, thinning out on steep rock
        // and absent below the full level. One clump at most per cell of a jittered grid.
        vec2 sp = vWorld.xz / 3.0;
        vec2 sc = floor(sp);
        vec2 sf = fract(sp);
        vec3 hh = fract(sin(vec3(dot(sc, vec2(127.1, 311.7)), dot(sc, vec2(269.5, 183.3)), dot(sc, vec2(419.2, 371.9)))) * 43758.5453);
        // Ragged edges: the grit texture pushes each clump's outline in and out.
        float dd = length(sf - 0.2 - hh.xy * 0.6) + (texture2D(uDetail, vWorld.xz / 1.7).r - 0.5) * 0.16;
        float soft = fwidth(dd) + 0.02;
        float radius = mix(0.15, 0.23, veg);
        float clump = (1.0 - smoothstep(radius - soft, radius + soft, dd * (0.75 + 0.6 * hh.z)));
        float drySlope = smoothstep(mix(0.6, 0.4, veg), mix(0.85, 0.65, veg), vUp) * (1.0 - step(0.5, vBasin) * step(vWorld.y, uFull + 0.3));
        // Patchy: thick in some hollows, none on bare patches, following the grit's large-scale pattern.
        float patchy = smoothstep(0.35, 0.65, texture2D(uDetail, vWorld.xz / 210.0).r * 0.6 + texture2D(uDetail, vWorld.zx / 77.0).g * 0.4);
        // Where the satellite sees woodland, the clumps are trees: denser, bigger and darker green.
        vec3 clumpTint = mix(vec3(0.48, 0.48, 0.4), vec3(0.3, 0.37, 0.24), veg);
        diffuseColor.rgb *= mix(vec3(1.0), clumpTint, clump * step(hh.z, mix(0.6 * patchy, 0.92, veg)) * drySlope);
        // Ridges and steep slopes: broken grey-brown rock showing through.
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.86, 0.84, 0.82), steep * 0.6);
        if (vBasin > 0.5 && vWorld.y < uFull && vWorld.y > uLevel - 0.4) {
          float wet = 1.0 - smoothstep(0.0, 1.6, vWorld.y - uLevel);
          // Shader colours are linear: this is a dusty sediment beige (about #957d62 before lighting).
          vec3 bleached = vec3(0.30, 0.22, 0.14) * (0.9 + 0.1 * smoothstep(-0.3, 0.3, sin(vWorld.y * 5.0)));
          diffuseColor.rgb = mix(bleached, diffuseColor.rgb * 0.55, wet);
        }`,
      )
  }
  return mat
}

/** Arid ground colours: dusty ochre, red-brown rock, patches of scrub; bare rock on steep faces. */
const colourGround = (geo: THREE.BufferGeometry, fbm: ReturnType<typeof makeNoise>, extra?: (i: number, c: THREE.Color) => void) => {
  const pos = geo.attributes['position']!
  const colors = new Float32Array(pos.count * 3)
  const rock = new THREE.Color(0x8a6c4c)
  const ochre = new THREE.Color(0xb48a58)
  const scrub = new THREE.Color(0x5f6435)
  const cliff = new THREE.Color(0x8c6045)
  const c = new THREE.Color()
  geo.computeVertexNormals()
  const normals = geo.attributes['normal']!
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const n = fbm(x * 0.03 + 9, z * 0.03, 3)
    c.copy(ochre).lerp(rock, smoothstep(0.35, 0.7, n))
    c.lerp(scrub, smoothstep(0.55, 0.8, fbm(x * 0.02 + 70, z * 0.02, 3)) * 0.7)
    extra?.(i, c)
    c.lerp(cliff, smoothstep(0.25, 0.6, 1 - normals.getY(i)) * 0.8)
    c.toArray(colors, i * 3)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
}

/** Concrete, mapped by world position so joints run level across every face instead of stretching. */
const concreteMaterial = (seed: number) => {
  const tex = concrete(seed)
  return new THREE.MeshStandardMaterial({
    map: tex.map,
    bumpMap: tex.bump,
    bumpScale: 1.5,
    vertexColors: true,
    roughness: 0.88,
    metalness: 0,
    // Little sky reflection: concrete in the open looks warm grey, not blue.
    envMapIntensity: 0.12,
  })
}
const worldUv = (geo: THREE.BufferGeometry, scale: number, bottom: number, top: number, tone = 1) => {
  const p = geo.attributes['position']!
  const uv = new Float32Array(p.count * 2)
  const col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = (p.getX(i) + p.getZ(i) * 0.7) / scale
    uv[i * 2 + 1] = (p.getY(i) - p.getZ(i) * 0.6 + p.getX(i) * 0.3) / scale
    // Weathering: darker toward the base, where it stays damp.
    const k = (0.72 + 0.28 * smoothstep(bottom, top, p.getY(i))) * tone
    col.set([k, k, k * 0.98], i * 3)
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
}

// ---------- the imagined valley, for the national view and for dams without a known site ----------

const BED = 0 // valley floor at the foot of the wall
const FULL = 40 // water level when the dam is full
const CREST = 45 // top of the wall
const WALL_HALF = 70 // half the wall's length; its ends sink into the hillsides

const buildValley = (stage: Stage, rate: number, s: number) => {
  const { scene } = stage
  const fbm = makeNoise(s)
  const level = BED + (Math.min(Math.max(rate, 0), 100) / 100) * (FULL - BED)
  scene.fog = new THREE.Fog(0xc9d6dc, 380, 1300)

  const meander = (z: number) => 18 * Math.sin(z * 0.011 + (s % 7)) * smoothstep(10, 160, Math.abs(z))
  // Narrow at the wall, wider upstream for the lake, and opening out downstream so the camera sees in.
  const halfWidth = (z: number) =>
    (z < 0 ? 30 + smoothstep(0, 140, -z) * 70 + Math.min(-z, 400) * 0.12 : 26 + Math.min(Math.max(z - 25, 0), 200) * 0.45) + 14 * (fbm(z * 0.015, 3.3) - 0.5)
  const floor = (z: number) => (z < 0 ? BED + Math.min(-z, 420) * 0.07 : BED - 3 - z * 0.015)
  const ground = (x: number, z: number) => {
    const t = Math.abs(x - meander(z)) / halfWidth(z)
    // Downstream the hills drop away, so nothing stands between the camera and the wall.
    const lower = z > 0 ? 1 - 0.65 * smoothstep(15, 110, z) : 1
    const walls = 64 * lower * smoothstep(0.3, 1.8, t) ** 1.3
    const ridges = 30 * (fbm(x * 0.011 + 40, z * 0.011) - 0.4) * smoothstep(0.8, 2, t)
    const rough = 5 * (fbm(x * 0.05, z * 0.05, 4) - 0.5)
    let h = floor(z) + walls + ridges + rough
    // The old river channel stays lower than the lake bed: when the lake is nearly empty, what is left lies in it.
    const dx = (x - meander(z)) / 16
    h -= 10 * Math.exp(-dx * dx) * (z < 0 ? 1 : smoothstep(40, 0, z))
    // Rock strata: on the slopes, the ground steps in soft terraces a few metres high.
    const steep = smoothstep(0.5, 1.2, t)
    const step = 4.5
    const terraced = Math.floor(h / step) * step + step * smoothstep(0.55, 1, (h / step) % 1)
    h += (terraced - h) * 0.75 * steep
    // Abutments: the hillsides beside the wall always rise above its crest.
    const abut = smoothstep(30, 0, Math.abs(z)) * smoothstep(1, 1.5, t) * 12
    // Mountains close the head of the valley, so the lake mirrors slopes rather than an empty horizon.
    const range = 120 * smoothstep(-300, -560, z) * (0.55 + 0.45 * fbm(x * 0.007 + 3, 5.5, 4))
    return h + abut + range + 1.4 * (fbm(x * 0.15, z * 0.15, 3) - 0.5)
  }

  const SIZE = 900
  const SEG = 300
  const terrainGeo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG)
  terrainGeo.rotateX(-Math.PI / 2)
  terrainGeo.translate(0, 0, -150)
  const pos = terrainGeo.attributes['position']!
  const basin = new Float32Array(pos.count)
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, ground(pos.getX(i), pos.getZ(i)))
    basin[i] = pos.getZ(i) < 1 ? 1 : 0
  }
  terrainGeo.setAttribute('basin', new THREE.BufferAttribute(basin, 1))
  const silt = new THREE.Color(0x5e4e3c)
  colourGround(terrainGeo, fbm, (i, c) => {
    if (pos.getY(i) < FULL - 2 && pos.getZ(i) < 0) c.lerp(silt, 0.6)
  })
  const terrain = new THREE.Mesh(terrainGeo, groundMaterial(s, { level, full: FULL }))
  terrain.receiveShadow = true
  terrain.castShadow = true
  scene.add(terrain)

  // Wall: a gravity dam, vertical upstream face, sloping downstream face.
  const profile = new THREE.Shape()
  profile.moveTo(-4, BED - 14)
  profile.lineTo(-4, CREST)
  profile.lineTo(5, CREST)
  profile.lineTo(5, CREST - 5)
  profile.lineTo(5 + 0.72 * (CREST - 5 - (BED - 14)), BED - 14)
  profile.closePath()
  const wallGeo = new THREE.ExtrudeGeometry(profile, { depth: WALL_HALF * 2, bevelEnabled: false, steps: 1 })
  wallGeo.rotateY(-Math.PI / 2)
  wallGeo.translate(WALL_HALF + meander(0), 0, 0)
  worldUv(wallGeo, 30, BED - 14, CREST)
  const wall = new THREE.Mesh(wallGeo, concreteMaterial(s))
  wall.castShadow = true
  wall.receiveShadow = true
  scene.add(wall)

  // Crest road: parapets on both edges and a few lamp posts.
  const parapetMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c6, roughness: 0.8 })
  for (const z of [-3.6, 4.6]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(WALL_HALF * 2, 1.1, 0.4), parapetMat)
    p.position.set(meander(0), CREST + 0.55, z)
    p.castShadow = true
    scene.add(p)
  }
  const postGeo = new THREE.CylinderGeometry(0.15, 0.2, 5, 6)
  const posts = new THREE.InstancedMesh(postGeo, new THREE.MeshStandardMaterial({ color: 0x3d4447, roughness: 0.6, metalness: 0.4 }), 9)
  const m = new THREE.Matrix4()
  for (let i = 0; i < 9; i++) posts.setMatrixAt(i, m.makeTranslation(meander(0) - 48 + i * 12, CREST + 2.5, 4.6))
  posts.castShadow = true
  scene.add(posts)

  // Water: the reservoir behind the wall, and the river below it.
  const reservoirGeo = new THREE.PlaneGeometry(SIZE, 640)
  reservoirGeo.translate(0, 322, 0)
  const water = makeWater(reservoirGeo, stage.sun, level)
  scene.add(water)

  const riverGeo = new THREE.PlaneGeometry(SIZE, 600)
  riverGeo.rotateX(-Math.PI / 2)
  const river = new THREE.Mesh(riverGeo, new THREE.MeshStandardMaterial({ color: 0x24484a, roughness: 0.15, metalness: 0.1, envMapIntensity: 1.2 }))
  river.position.set(0, BED - 4.5, 302)
  scene.add(river)

  return {
    target: new THREE.Vector3(meander(0), 12, -50),
    radius: 330,
    azimuth: THREE.MathUtils.degToRad(6),
    water,
  }
}

// ---------- a dam's real site ----------

/** Heights are stretched a little so valleys read at this distance; the map is otherwise true to scale. */
const EXAGGERATE = 1.25
const WORLD = 900 // scene units across the terrain square

/** Reads the terrain image: height in tenths of a metre in red and green, flags in blue. */
const readTerrain = async (url: string, n: number) => {
  const blob = await (await fetch(url)).blob()
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = n
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bitmap, 0, 0)
  const px = ctx.getImageData(0, 0, n, n).data
  const height = new Float32Array(n * n)
  const flags = new Uint8Array(n * n)
  for (let k = 0; k < n * n; k++) {
    height[k] = (px[k * 4]! * 256 + px[k * 4 + 1]!) / 10
    flags[k] = px[k * 4 + 2]!
  }
  return { height, flags }
}

/** Water level for a fill rate, from the site's volume curve. */
const levelFor = (curve: [number, number][], rate: number) => {
  const f = Math.min(Math.max(rate, 0), 100) / 100
  for (let i = 1; i < curve.length; i++) {
    const [l0, v0] = curve[i - 1]!
    const [l1, v1] = curve[i]!
    if (f <= v1) return v1 === v0 ? l1 : l0 + ((f - v0) / (v1 - v0)) * (l1 - l0)
  }
  return curve.at(-1)![0]
}

const buildSite = (
  stage: Stage,
  rate: number,
  s: number,
  site: Site,
  terrain: { height: number[] | Float32Array; flags: Uint8Array },
  picture: THREE.Texture | null,
) => {
  // The average colour along the picture's border, for the land drawn beyond it.
  let edgeColour: THREE.Color | null = null
  let grade: { hue: THREE.Color; scale: number } | null = null
  if (picture) {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(picture.image as CanvasImageSource, 0, 0, 64, 64)
    const px = ctx.getImageData(0, 0, 64, 64).data
    let r = 0
    let g = 0
    let b = 0
    let count = 0
    for (let i = 0; i < 64; i++) {
      for (const [x, y] of [[i, 0], [i, 63], [0, i], [63, i]] as const) {
        const o = (y * 64 + x) * 4
        r += px[o]!
        g += px[o + 1]!
        b += px[o + 2]!
        count++
      }
    }
    edgeColour = new THREE.Color().setRGB(r / count / 255, g / count / 255, b / count / 255, THREE.SRGBColorSpace)
    // The picture's average, for grading it to the colours of the hills in the dam's photo.
    if (site.land) {
      let mr = 0
      let mg = 0
      let mb = 0
      let count = 0
      for (let i = 0; i < px.length; i += 4) {
        // Land only: open water shows from space at least as blue as it is red.
        if (px[i + 2]! >= px[i]!) continue
        mr += px[i]!
        mg += px[i + 1]!
        mb += px[i + 2]!
        count++
      }
      count = Math.max(1, count)
      const mean = new THREE.Color().setRGB(mr / count / 255, mg / count / 255, mb / count / 255, THREE.SRGBColorSpace)
      const land = new THREE.Color(site.land)
      const lumOf = (c: THREE.Color) => c.r * 0.299 + c.g * 0.587 + c.b * 0.114
      // The hills take the photo's hue; the satellite keeps their pattern of light and dark (ridges, gullies,
      // woodland), scaled so that on average they are as bright as in the photo.
      grade = {
        // Warmed a touch: the scene lights the ground with blue sky again, on top of the sky in the photo.
        hue: land.clone().multiply(new THREE.Color(1.04, 1, 0.92)).multiplyScalar(1 / Math.max(0.01, lumOf(land))),
        scale: Math.min(1.6, Math.max(0.5, lumOf(land) / Math.max(0.01, lumOf(mean)))),
      }
      const edgeLum = lumOf(edgeColour) * grade.scale
      edgeColour.lerp(grade.hue.clone().multiplyScalar(edgeLum), 0.8)
    }
    // Toned down the same way as the picture in the ground's shader, so the two match at the edge.
    const lum = edgeColour.r * 0.299 + edgeColour.g * 0.587 + edgeColour.b * 0.114
    const keep = grade ? 1 : 0.85 - 0.35 * smoothstep(0.01, 0.08, edgeColour.r - edgeColour.g)
    edgeColour.setRGB(
      lum * 1.04 * (1 - keep) + edgeColour.r * keep,
      lum * (1 - keep) + edgeColour.g * keep,
      lum * 0.94 * (1 - keep) + edgeColour.b * keep,
    )
  }
  const { scene } = stage
  const fbm = makeNoise(s)
  const { n, size } = site
  const k = WORLD / size // scene units per metre, across
  const base = site.min
  const Y = (metres: number) => (metres - base) * k * EXAGGERATE
  const cell = size / (n - 1)
  const h = Float32Array.from(terrain.height, (v) => v + site.min)
  const flags = terrain.flags
  const levelM = levelFor(site.curve, rate)

  // The wall's line: its main axis, and the middle of the footprint across it at each step along it.
  const foot = site.footprint
  const mx = foot.reduce((a, p) => a + p[0], 0) / foot.length
  const mz = foot.reduce((a, p) => a + p[1], 0) / foot.length
  const up = new THREE.Vector2(site.upstream[0], site.upstream[1])
  const axis = new THREE.Vector2(-up.y, up.x)
  const centre: THREE.Vector2[] = []
  if (site.closed) {
    const along = foot.map(([x, z]) => (x - mx) * axis.x + (z - mz) * axis.y)
    const lo = Math.min(...along)
    const hi = Math.max(...along)
    const steps = Math.max(8, Math.ceil((hi - lo) / 8))
    const offsets: number[] = []
    for (let i = 0; i <= steps; i++) {
      const t = lo + ((hi - lo) * i) / steps
      const cuts: number[] = []
      for (let e = 1; e < foot.length; e++) {
        const a = along[e - 1]!
        const b = along[e]!
        if ((a - t) * (b - t) > 0 || a === b) continue
        const r = (t - a) / (b - a)
        const x = foot[e - 1]![0] + (foot[e]![0] - foot[e - 1]![0]) * r
        const z = foot[e - 1]![1] + (foot[e]![1] - foot[e - 1]![1]) * r
        cuts.push((x - mx) * up.x + (z - mz) * up.y)
      }
      offsets.push(cuts.length ? (Math.min(...cuts) + Math.max(...cuts)) / 2 : NaN)
    }
    if (site.kind === 'embankment') {
      // A bank of rock is built on one gentle curve. Fit one (least squares, offset = a + b·t + c·t²), and keep
      // it gentle enough that faces reaching far up- and downstream of the line never fold over themselves.
      const pts = offsets.map((o, i) => [lo + ((hi - lo) * i) / steps, o] as const).filter(([, o]) => Number.isFinite(o))
      const m = pts.length
      const S = (p: number) => pts.reduce((a, [t]) => a + t ** p, 0)
      const T = (p: number) => pts.reduce((a, [t, o]) => a + t ** p * o, 0)
      // Normal equations for the three coefficients, solved by Cramer's rule.
      const A = [
        [m, S(1), S(2)],
        [S(1), S(2), S(3)],
        [S(2), S(3), S(4)],
      ]
      const B = [T(0), T(1), T(2)]
      const det = (M: number[][]) =>
        M[0]![0]! * (M[1]![1]! * M[2]![2]! - M[1]![2]! * M[2]![1]!) -
        M[0]![1]! * (M[1]![0]! * M[2]![2]! - M[1]![2]! * M[2]![0]!) +
        M[0]![2]! * (M[1]![0]! * M[2]![1]! - M[1]![1]! * M[2]![0]!)
      const D = det(A)
      const solve = (col: number) => det(A.map((row, r) => row.map((v, c) => (c === col ? B[r]! : v)))) / D
      const reachM = 1.7 * Math.max(10, site.crest - site.min) + 10
      const a = m >= 3 && D ? solve(0) : 0
      const b = m >= 3 && D ? solve(1) : 0
      const c = m >= 3 && D ? Math.max(-1 / (4 * reachM), Math.min(1 / (4 * reachM), solve(2))) : 0
      for (let i = 0; i <= steps; i++) {
        const t = lo + ((hi - lo) * i) / steps
        const o = a + b * t + c * t * t
        centre.push(new THREE.Vector2(mx + axis.x * t + up.x * o, mz + axis.y * t + up.y * o))
      }
    }
    // Smooth the middle line, so the wall follows the footprint's curve without its mapping jitter.
    for (let i = 0; i <= steps && site.kind !== 'embankment'; i++) {
      let sum = 0
      let count = 0
      for (let j = Math.max(0, i - 3); j <= Math.min(steps, i + 3); j++) {
        if (Number.isFinite(offsets[j]!)) {
          sum += offsets[j]!
          count++
        }
      }
      const t = lo + ((hi - lo) * i) / steps
      const o = count ? sum / count : 0
      centre.push(new THREE.Vector2(mx + axis.x * t + up.x * o, mz + axis.y * t + up.y * o))
    }
  } else {
    for (let e = 1; e < foot.length; e++) {
      const a = new THREE.Vector2(...foot[e - 1]!)
      const b = new THREE.Vector2(...foot[e]!)
      const steps = Math.max(1, Math.ceil(a.distanceTo(b) / 8))
      for (let i = e === 1 ? 0 : 1; i <= steps; i++) centre.push(a.clone().lerp(b, i / steps))
    }
  }

  // Under the footprint, the elevation data shows the old dam as a blurred hump; put back the valley floor
  // by taking the lower of the ground just upstream and just downstream of it.
  const grid = (x: number, z: number) => {
    const i = Math.min(n - 1, Math.max(0, Math.round((x + size / 2) / cell)))
    const j = Math.min(n - 1, Math.max(0, Math.round((z + size / 2) / cell)))
    return j * n + i
  }
  const halfWidth = (site.widthM ?? 30) / 2
  const reach = halfWidth + cell * 1.5
  const fixed = Float32Array.from(h)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const kk = j * n + i
      if (!(flags[kk]! & 2)) continue
      const x = -size / 2 + i * cell
      const z = -size / 2 + j * cell
      const a = h[grid(x + up.x * reach, z + up.y * reach)]!
      const b = h[grid(x - up.x * reach, z - up.y * reach)]!
      fixed[kk] = Math.min(h[kk]!, Math.min(a, b))
    }
  }

  // Ground.
  const geo = new THREE.PlaneGeometry(WORLD, WORLD, n - 1, n - 1)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes['position']!
  const basin = new Float32Array(pos.count)
  let toe = Infinity
  for (let kk = 0; kk < n * n; kk++) {
    pos.setY(kk, Y(fixed[kk]!))
    basin[kk] = flags[kk]! & 1 ? 1 : 0
    if (flags[kk]! & 2) toe = Math.min(toe, fixed[kk]!)
  }
  // The ring covers the basin's shore too, one step beyond the cells under water when full.
  const ring = Float32Array.from(basin)
  for (let j = 1; j < n - 1; j++) {
    for (let i = 1; i < n - 1; i++) {
      const kk = j * n + i
      if (!basin[kk] && (basin[kk - 1] || basin[kk + 1] || basin[kk - n] || basin[kk + n])) ring[kk] = 1
    }
  }
  geo.setAttribute('basin', new THREE.BufferAttribute(ring, 1))
  const silt = new THREE.Color(0x5e4e3c)
  colourGround(geo, fbm, (i, c) => {
    if (basin[i] && fixed[i]! < levelM) c.lerp(silt, 0.6)
  })
  const ground = new THREE.Mesh(geo, groundMaterial(s, { level: Y(levelM), full: Y(site.full) }, picture, grade))
  ground.receiveShadow = true
  ground.castShadow = true
  scene.add(ground)

  // Beyond the measured square, the land carries on: a wide, coarser sheet that starts at the square's
  // edge heights and settles into low, hazy hills, so the view never ends at a cliff. Inside the square it
  // sits just under the measured ground, out of sight. Fog hides where it stops.
  {
    const groundAt = (x: number, z: number) => {
      const fi = Math.min(n - 1.001, Math.max(0, (x / WORLD + 0.5) * (n - 1)))
      const fj = Math.min(n - 1.001, Math.max(0, (z / WORLD + 0.5) * (n - 1)))
      const i = Math.floor(fi)
      const j = Math.floor(fj)
      const u = fi - i
      const v = fj - j
      const at = (ii: number, jj: number) => pos.getY(jj * n + ii)
      return at(i, j) * (1 - u) * (1 - v) + at(i + 1, j) * u * (1 - v) + at(i, j + 1) * (1 - u) * v + at(i + 1, j + 1) * u * v
    }
    let mean = 0
    for (let i = 0; i < n; i++) mean += pos.getY(i) + pos.getY((n - 1) * n + i) + pos.getY(i * n) + pos.getY(i * n + n - 1)
    mean /= 4 * n
    let lowest = Infinity
    for (let i = 0; i < n * n; i++) lowest = Math.min(lowest, pos.getY(i))
    const SPAN = WORLD * 6
    const skirt = new THREE.PlaneGeometry(SPAN, SPAN, 270, 270)
    skirt.rotateX(-Math.PI / 2)
    const sp = skirt.attributes['position']!
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i)
      const z = sp.getZ(i)
      const out = Math.hypot(Math.max(0, Math.abs(x) - WORLD / 2), Math.max(0, Math.abs(z) - WORLD / 2))
      const settle = smoothstep(0, 600, out)
      const hills = (fbm(x * 0.004 + 11, z * 0.004, 4) - 0.45) * 110 * settle
      // Well inside the square it drops right away, so it never shows where the ground is cut down later
      // (around the wall); only near the edges does it follow the ground, to meet it without a gap.
      const inside = Math.min(WORLD / 2 - Math.abs(x), WORLD / 2 - Math.abs(z))
      const y =
        out > 0 ? groundAt(x, z) * (1 - settle) + mean * settle + hills : inside > 30 ? lowest - 40 : groundAt(x, z) - 3
      sp.setY(i, y)
    }
    skirt.setAttribute('basin', new THREE.BufferAttribute(new Float32Array(sp.count), 1))
    // Coloured like the edge of the satellite picture, so the two meet without a seam of colour.
    colourGround(skirt, fbm, edgeColour ? (i, c) => c.copy(edgeColour).multiplyScalar(0.88 + 0.24 * fbm(sp.getX(i) * 0.01, sp.getZ(i) * 0.01, 3)) : undefined)
    const far = new THREE.Mesh(skirt, picture ? groundMaterial(s, null) : ground.material)
    far.receiveShadow = true
    scene.add(far)
  }

  // The wall: a cross-section swept along its line. Sizes are in metres, then scaled like the ground.
  const crestY = Y(site.crest)
  const footY = Y(toe) - 6 * k * EXAGGERATE
  const H = site.crest - toe + 6
  type Profile = { pts: [number, number][]; faces: number[] }
  let profile: Profile
  if (site.kind === 'embankment') {
    // Rock-faced slopes reaching the footprint's mapped width, and a road along the top. The upstream face is
    // armoured with paler riprap; the downstream face is the dark rock fill itself.
    const top = 5
    // Rock fill stands at about 1 in 1.7 on both faces.
    const run = Math.min(Math.max(halfWidth - top, H * 1.7), H * 3.5)
    profile = {
      pts: [
        [top + run, 0],
        [top, H],
        [-top, H],
        [-top - run, 0],
      ],
      faces: [1, 2, 3],
    }
  } else if (site.kind === 'arch') {
    // A thin curved shell: about a fifth of its height thick at the base.
    const t = Math.max(4, H * 0.2)
    profile = {
      pts: [
        [t * 0.35, 0],
        [3, H],
        [-3, H],
        [-t * 0.65, 0],
      ],
      faces: [0, 2, 0],
    }
  } else {
    // Gravity: near-vertical upstream face, sloping downstream face, as wide at the base as three quarters of its height.
    profile = {
      pts: [
        [5 + H * 0.05, 0],
        [5, H],
        [-5, H],
        [-5, H - 6],
        [-5 - (H - 6) * 0.75, 0],
      ],
      faces: [0, 2, 0, 0],
    }
    if (site.stepped) {
      // Built in layers, the downstream face left as a stair: about 2 m steps, at most 24, each 0.75 as deep as high.
      const count = Math.min(24, Math.max(8, Math.round((H - 6) / 2)))
      const rise = (H - 6) / count
      const pts: [number, number][] = [[5 + H * 0.05, 0], [5, H], [-5, H], [-5, H - 6]]
      for (let s = 1; s <= count; s++) {
        const x = -5 - s * rise * 0.75
        pts.push([x, H - 6 - (s - 1) * rise], [x, H - 6 - s * rise])
      }
      // Treads in the parapets' paler concrete, risers in the wall's own, so the stair reads in daylight.
      profile = { pts, faces: [0, 2, 0, ...Array.from({ length: count }, () => [4, 0]).flat()] }
    }
  }
  // Centre the profile on the footprint's middle line: its base spans the footprint.
  const xs = profile.pts.map((p) => p[0])
  const shift = (Math.max(...xs) + Math.min(...xs)) / 2
  const topHalf = site.kind === 'arch' ? 3 : 5
  const perMetre = (crestY - footY) / H // scene units per metre, upward
  // At each step along the line: where it is, and which way is upstream there.
  const frames = centre.map((c, i) => {
    const prev = centre[Math.max(0, i - 1)]!
    const next = centre[Math.min(centre.length - 1, i + 1)]!
    const tangent = next.clone().sub(prev).normalize()
    let normal = new THREE.Vector2(-tangent.y, tangent.x)
    if (normal.dot(up) < 0) normal = normal.negate()
    return { c, normal }
  })
  // Cells lowered under the wall's lake-side face: the lake may run under it, to meet the face in a clean line.
  const underFace = new Uint8Array(n * n)
  if (site.kind === 'embankment') {
    // The elevation data still holds the real dam's slopes as a blurred bank in front of the drawn one. Wherever
    // the ground stands on the wall's base and above its faces, lower it just under them, so the whole face shows.
    const [oA, oB, oC, oD] = profile.pts.map(([o]) => o - shift) as [number, number, number, number]
    const surface = (o: number) => {
      if (o > oA || o < oD) return null
      if (o >= oB) return ((oA - o) / (oA - oB)) * H
      if (o >= oC) return H
      return ((o - oD) / (oC - oD)) * H
    }
    const footM = toe - 6
    let changed = false
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const kk = j * n + i
        // Above the crest is hillside.
        if (fixed[kk]! >= site.crest) continue
        const p = new THREE.Vector2(-size / 2 + i * cell, -size / 2 + j * cell)
        let best = 0
        let bestD = Infinity
        for (let f = 0; f < frames.length; f++) {
          const d = p.distanceToSquared(frames[f]!.c)
          if (d < bestD) {
            bestD = d
            best = f
          }
        }
        const fr = frames[best]!
        const rel = p.clone().sub(fr.c)
        // Beyond either end of the wall, leave the hillside alone.
        if ((best === 0 || best === frames.length - 1) && Math.abs(rel.x * fr.normal.y - rel.y * fr.normal.x) > cell) continue
        const o = rel.dot(fr.normal)
        const y = surface(o)
        if (y === null) {
          // Just beyond the lake-side foot the blurred bank would cut the lake off from the wall: lake there.
          // Only ground a little above the water is that bank; higher is the valley side, left alone.
          if (o > oA && o <= oA + 6 * cell && fixed[kk]! < levelM + 0.15 * H) {
            underFace[kk] = 1
            if (fixed[kk]! > levelM - 1.5) {
              fixed[kk] = levelM - 1.5
              pos.setY(kk, Y(levelM - 1.5))
              changed = true
            }
          }
          continue
        }
        if (o > 0) underFace[kk] = 1
        // Never below the natural ground just beyond the dam's toe on that side, so no trench opens up
        // where the valley floor is higher than the foot of the wall.
        const beyond = fr.c.clone().addScaledVector(fr.normal, o < 0 ? oD - 2 * cell : oA + 2 * cell)
        const natural = fixed[grid(beyond.x, beyond.y)]!
        // On the lake side, ground near the water (the blurred bank) always goes under the face: the water hides
        // any trench. Higher up it is the valley side, and keeps to the same rule as downstream.
        const nearWater = o > 0 && fixed[kk]! < levelM + 0.15 * H
        const top = nearWater ? footM + y - 1.5 : Math.max(footM + y - 1.5, Math.min(natural, fixed[kk]!))
        if (fixed[kk]! > top) {
          fixed[kk] = top
          pos.setY(kk, Y(top))
          changed = true
        }
      }
    }
    if (changed) {
      pos.needsUpdate = true
      geo.computeVertexNormals()
    }
  } else {
    // Concrete walls: the elevation data blurs the wall into a bank just upstream of it, which would stand out
    // of the lake in shards and teeth. Up to three cells beyond the lake-side face, ground below the crest
    // goes under the water.
    const reach = Math.max(...xs) - shift + 3 * cell
    let changed = false
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const kk = j * n + i
        if (fixed[kk]! >= site.crest) continue
        const p = new THREE.Vector2(-size / 2 + i * cell, -size / 2 + j * cell)
        let best = 0
        let bestD = Infinity
        for (let f = 0; f < frames.length; f++) {
          const d = p.distanceToSquared(frames[f]!.c)
          if (d < bestD) {
            bestD = d
            best = f
          }
        }
        const fr = frames[best]!
        const rel = p.clone().sub(fr.c)
        if ((best === 0 || best === frames.length - 1) && Math.abs(rel.x * fr.normal.y - rel.y * fr.normal.x) > cell) continue
        const o = rel.dot(fr.normal)
        if (o <= 0 || o > reach) continue
        // Only ground a little above the water is that bank; higher is the valley side, left alone.
        if (fixed[kk]! >= levelM + 0.15 * H) continue
        underFace[kk] = 1
        if (fixed[kk]! > levelM - 1.5) {
          fixed[kk] = levelM - 1.5
          pos.setY(kk, Y(levelM - 1.5))
          changed = true
        }
      }
    }
    if (changed) {
      pos.needsUpdate = true
      geo.computeVertexNormals()
    }
  }
  const verts: number[] = []
  const groups: { start: number; count: number; mat: number }[] = []
  /** Sweeps a cross-section (offset upstream, metres above the foot) along the line, with caps at both ends. */
  const sweep = (pts: [number, number][], faces: number[], cap: number, closed = false) => {
    const rings = frames.map(({ c, normal }) =>
      pts.map(([o, y]) => new THREE.Vector3((c.x + normal.x * o) * k, footY + y * perMetre, (c.y + normal.y * o) * k)),
    )
    const P = pts.length
    for (let f = 0; f < (closed ? P : P - 1); f++) {
      const start = verts.length / 3
      const g = (f + 1) % P
      for (let i = 1; i < rings.length; i++) {
        const a = rings[i - 1]![f]!
        const b = rings[i - 1]![g]!
        const c = rings[i]![f]!
        const d = rings[i]![g]!
        verts.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...b.toArray(), ...d.toArray(), ...c.toArray())
      }
      groups.push({ start, count: verts.length / 3 - start, mat: faces[f]! })
    }
    // End caps, so the inside never shows where a hillside is lower than the crest.
    for (const r of [rings[0]!, rings.at(-1)!]) {
      const start = verts.length / 3
      for (let i = 1; i < P - 1; i++) verts.push(...r[0]!.toArray(), ...r[i]!.toArray(), ...r[i + 1]!.toArray())
      groups.push({ start, count: verts.length / 3 - start, mat: cap })
    }
  }
  const cap = site.kind === 'embankment' ? 3 : 0
  sweep(
    profile.pts.map(([o, y]) => [o - shift, y]),
    profile.faces,
    cap,
  )
  // Low walls along both edges of the crest road.
  const crestMid = (profile.pts[1]![0] + profile.pts[2]![0]) / 2 - shift
  for (const side of [1, -1]) {
    const o = crestMid + side * (topHalf - 0.4)
    sweep(
      [
        [o - 0.3, H],
        [o - 0.3, H + 1.1],
        [o + 0.3, H + 1.1],
        [o + 0.3, H],
      ],
      [4, 4, 4, 4],
      4,
      true,
    )
  }
  const wallGeo = new THREE.BufferGeometry()
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  for (const g of groups) wallGeo.addGroup(g.start, g.count, g.mat)
  wallGeo.computeVertexNormals()
  // Texture repeats in scene units; stones of rock fill are a metre or two across, concrete pours a few metres.
  worldUv(wallGeo, (site.kind === 'embankment' ? 34 : 30 / 0.2) * k, footY, crestY, 0.82)
  const stone = riprap(s)
  const rockMaterial = (color: number) =>
    new THREE.MeshStandardMaterial({ map: stone.map, bumpMap: stone.bump, bumpScale: 1, color, roughness: 0.95, envMapIntensity: 0.3, vertexColors: true })
  const mats = [
    concreteMaterial(s),
    rockMaterial(0xe4ddd2),
    new THREE.MeshStandardMaterial({ color: 0x4a4744, roughness: 0.9, envMapIntensity: 0.2 }),
    rockMaterial(0x9c9286),
    new THREE.MeshStandardMaterial({ color: 0xc2bcb2, roughness: 0.85, envMapIntensity: 0.2 }),
  ]
  // Both sides drawn: the swept faces wind one way or the other depending on the order of the line's points.
  for (const m of mats) m.side = THREE.DoubleSide
  if (site.wall && site.kind !== 'embankment') {
    // The photo's concrete, lifted to make up for the texture's own grey and the scene's exposure.
    const tint = new THREE.Color(site.wall).multiplyScalar(1.35)
    ;(mats[0] as THREE.MeshStandardMaterial).color.copy(tint)
    ;(mats[4] as THREE.MeshStandardMaterial).color.copy(tint).multiplyScalar(1.1)
  }
  const wall = new THREE.Mesh(wallGeo, mats)
  wall.castShadow = true
  wall.receiveShadow = true
  scene.add(wall)

  if (site.marking && site.kind === 'embankment') {
    // The star in its circle and "الله الوطن الملك", laid out as the photo shows them, drawn on a sheet that
    // follows the downstream face a little above the stones.
    const W = 1024
    const c2 = document.createElement('canvas')
    c2.width = W
    c2.height = W / 2
    const g = c2.getContext('2d')!
    g.fillStyle = g.strokeStyle = '#efebe3'
    g.lineJoin = g.lineCap = 'round'
    g.lineWidth = 8
    const cx = 390
    const cy = 300
    const r = 118
    g.beginPath()
    g.arc(cx, cy, r, 0, Math.PI * 2)
    g.stroke()
    g.beginPath()
    for (let i = 0; i <= 5; i++) {
      const a = -Math.PI / 2 + (i * 4 * Math.PI) / 5
      const x = cx + Math.cos(a) * r * 0.95
      const y = cy + Math.sin(a) * r * 0.95
      if (i) g.lineTo(x, y)
      else g.moveTo(x, y)
    }
    g.stroke()
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.direction = 'rtl'
    g.font = 'bold 120px "Noto Naskh Arabic", "Segoe UI", Arial, sans-serif'
    g.font = '400 112px "Noto Naskh Arabic", "Segoe UI", Arial, sans-serif'
    g.fillText('الوطن', 225, 165)
    g.fillText('الله', 700, 140)
    g.fillText('الملك', 680, 395)
    // Laid in stones: break the lines up into pebbles.
    g.globalCompositeOperation = 'destination-out'
    let seedBits = s + 41
    const rnd = () => {
      seedBits = Math.imul(seedBits ^ (seedBits >>> 15), 2246822507) + 0x9e3779b9
      return ((seedBits ^ (seedBits >>> 13)) >>> 0) / 4294967296
    }
    for (let i = 0; i < 22000; i++) g.fillRect(rnd() * W, rnd() * (W / 2), 1.5 + rnd() * 2.5, 1.5 + rnd() * 2.5)
    const mark = new THREE.CanvasTexture(c2)
    mark.colorSpace = THREE.SRGBColorSpace
    mark.anisotropy = 8
    const lengths = [0]
    for (let i = 1; i < frames.length; i++) lengths.push(lengths[i - 1]! + frames[i]!.c.distanceTo(frames[i - 1]!.c))
    const total = lengths.at(-1)!
    const at = (d: number) => {
      let i = 1
      while (i < lengths.length - 1 && lengths[i]! < d) i++
      const r2 = (d - lengths[i - 1]!) / (lengths[i]! - lengths[i - 1]! || 1)
      return { c: frames[i - 1]!.c.clone().lerp(frames[i]!.c, r2), n: frames[i]!.normal }
    }
    const [bo, bottom] = profile.pts[3]!
    const [to, top] = profile.pts[2]!
    const o3 = bo - shift
    const o2 = to - shift
    const len = Math.hypot(o2 - o3, top - bottom)
    const lift = 0.6
    // Read from downstream: the sheet's left is the viewer's left, looking upstream.
    const first = frames[0]!
    const last = frames.at(-1)!
    const flip = (last.c.x - first.c.x) * -first.normal.y + (last.c.y - first.c.y) * first.normal.x < 0
    const NU = 40
    const NV = 10
    const pos: number[] = []
    const uvs: number[] = []
    for (let j = 0; j <= NV; j++) {
      const v = 0.1 + (j / NV) * 0.82
      const o = o3 + (o2 - o3) * v - ((top - bottom) / len) * lift
      const y = bottom + (top - bottom) * v + ((o2 - o3) / len) * lift
      for (let i = 0; i <= NU; i++) {
        const u = i / NU
        const p = at(total * (0.27 + u * 0.58))
        pos.push((p.c.x + p.n.x * o) * k, footY + y * perMetre, (p.c.y + p.n.y * o) * k)
        uvs.push(flip ? 1 - u : u, j / NV)
      }
    }
    const idx: number[] = []
    for (let j = 0; j < NV; j++) {
      for (let i = 0; i < NU; i++) {
        const a = j * (NU + 1) + i
        idx.push(a, a + 1, a + NU + 1, a + 1, a + NU + 2, a + NU + 1)
      }
    }
    const sheet = new THREE.BufferGeometry()
    sheet.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    sheet.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    sheet.setIndex(idx)
    sheet.computeVertexNormals()
    const decal = new THREE.Mesh(
      sheet,
      new THREE.MeshStandardMaterial({
        map: mark,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        roughness: 0.9,
        envMapIntensity: 0.3,
        side: THREE.DoubleSide,
      }),
    )
    decal.receiveShadow = true
    scene.add(decal)
  }

  // Lamp posts along the lake side of the road, about every 40 m.
  {
    const lengths = [0]
    for (let i = 1; i < frames.length; i++) lengths.push(lengths[i - 1]! + frames[i]!.c.distanceTo(frames[i - 1]!.c))
    const total = lengths.at(-1)!
    const count = Math.max(2, Math.floor(total / 40))
    const pole = new THREE.CylinderGeometry(0.12, 0.16, 1, 6)
    pole.translate(0, 0.5, 0)
    const posts = new THREE.InstancedMesh(pole, new THREE.MeshStandardMaterial({ color: 0x9aa0a2, roughness: 0.5, metalness: 0.5 }), count)
    const m = new THREE.Matrix4()
    const height = 9 * perMetre
    for (let p = 0; p < count; p++) {
      const at = ((p + 0.5) / count) * total
      let i = 1
      while (i < lengths.length - 1 && lengths[i]! < at) i++
      const r = (at - lengths[i - 1]!) / (lengths[i]! - lengths[i - 1]! || 1)
      const c = frames[i - 1]!.c.clone().lerp(frames[i]!.c, r)
      const nrm = frames[i]!.normal
      const o = crestMid + (topHalf - 0.4)
      m.makeScale(Math.max(1, 0.5 / k), height, Math.max(1, 0.5 / k))
      m.setPosition((c.x + nrm.x * o) * k, crestY + 1.1 * perMetre, (c.y + nrm.y * o) * k)
      posts.setMatrixAt(p, m)
    }
    posts.castShadow = true
    scene.add(posts)
  }

  // Water: the cells of the basin below the level, plus a margin of dry cells that the shore covers.
  const levelY = Y(levelM)
  // Under the lake-side face the water runs on, hidden by the wall, so the two meet in a clean line.
  const wet = (kk: number) => !!underFace[kk] || (!!(flags[kk]! & 1) && fixed[kk]! < levelM)
  const quads: number[] = []
  if (levelM > site.curve[0]![0]) {
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const corners = [j * n + i, j * n + i + 1, (j + 1) * n + i, (j + 1) * n + i + 1]
        if (!corners.some(wet)) continue
        // A corner above the water but outside the basin (the far side of the wall) keeps the water out.
        if (corners.some((c) => !(flags[c]! & 1) && !underFace[c] && fixed[c]! < levelM)) continue
        const x0 = (-size / 2 + i * cell) * k
        const z0 = (-size / 2 + j * cell) * k
        const x1 = x0 + cell * k
        const z1 = z0 + cell * k
        // In the water's own plane, y is minus the world z.
        quads.push(x0, -z0, 0, x0, -z1, 0, x1, -z0, 0, x1, -z0, 0, x0, -z1, 0, x1, -z1, 0)
      }
    }
  }
  let water: Water | null = null
  if (quads.length) {
    const wgeo = new THREE.BufferGeometry()
    wgeo.setAttribute('position', new THREE.Float32BufferAttribute(quads, 3))
    const uv = new Float32Array((quads.length / 3) * 2)
    wgeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    wgeo.computeVertexNormals()
    water = makeWater(wgeo, stage.sun, levelY, site.water ?? null)
    scene.add(water)
  }

  // Camera: downstream of the wall and above it, looking up the valley at the wall and the lake.
  const lengthM = centre.length > 1 ? centre[0]!.distanceTo(centre.at(-1)!) : 200
  const target = new THREE.Vector3(mx * k, (footY + crestY) / 2, mz * k)
  const radius = Math.max(170, lengthM * k * 1.6) * (site.distance ?? 1)
  // Haze: far hills fade toward the colour of the sky at the horizon, as they do in the dry air.
  // In metres, so a small site is not fogged in: clear for a kilometre and a half, faded by nine.
  scene.fog = new THREE.Fog(0xd3dce0, Math.max(radius * 0.8, 1500 * k), Math.max(radius * 4.2, 9000 * k))
  const down = up.clone().negate()
  // Open where the site's photo was taken from, when one is known, so the two can be compared.
  return { target, radius, azimuth: Math.atan2(down.x, down.y) + THREE.MathUtils.degToRad(site.view ?? 0), water }
}

// ---------- mount ----------

export async function mountDam(canvas: HTMLCanvasElement, { rate, seed, motion, site }: DamSceneOptions): Promise<() => void> {
  const s = hashString(seed)
  const downAzimuth = site ? Math.atan2(-site.data.upstream[0], -site.data.upstream[1]) : 0
  // Sun from downstream and to one side, so the face of the wall is lit and the hills cast shadows on it.
  // Where the scene opens on a photo's viewpoint, light it from over the photographer's shoulder, as photos are.
  const sunAzimuth = site ? downAzimuth + THREE.MathUtils.degToRad((site.data.view ?? 0) + 56) : THREE.MathUtils.degToRad(62)
  const stage = makeStage(canvas, sunAzimuth)
  const { renderer, scene, camera } = stage
  let built
  if (site) {
    const [terrain, picture] = await Promise.all([
      readTerrain(site.terrain, site.data.n),
      new THREE.TextureLoader().loadAsync(site.imagery).catch(() => null),
    ])
    if (picture) {
      picture.colorSpace = THREE.SRGBColorSpace
      picture.anisotropy = renderer.capabilities.getMaxAnisotropy()
    }
    built = buildSite(stage, rate, s, site.data, terrain, picture)
  } else built = buildValley(stage, rate, s)
  stage.light.target.position.copy(built.target)
  stage.light.position.copy(stage.sun).multiplyScalar(300).add(built.target)

  const controls = new OrbitControls(camera, canvas)
  controls.target.copy(built.target)
  controls.enableZoom = false
  controls.enablePan = false
  controls.enableDamping = true
  // A dam matched to a photo taken from the air may start, and be turned, nearer straight down.
  controls.minPolarAngle = THREE.MathUtils.degToRad(Math.min(45, site?.data.polar ?? 45))
  controls.maxPolarAngle = THREE.MathUtils.degToRad(80)
  const spread = THREE.MathUtils.degToRad(site ? 70 : 28)
  // Limits wrap round at ±180°: OrbitControls reads min > max as a range that crosses it.
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
  controls.minAzimuthAngle = wrap(built.azimuth - spread)
  controls.maxAzimuthAngle = wrap(built.azimuth + spread)
  // Lower, with the horizon in view, where the scene opens on a photo's viewpoint: photos are taken from hills.
  const polar = THREE.MathUtils.degToRad(site?.data.polar ?? 56)
  const place = (azimuth: number) => {
    camera.position.setFromSphericalCoords(built.radius, polar, azimuth).add(built.target)
    camera.lookAt(built.target)
  }
  place(built.azimuth)
  controls.update()

  let touched = false
  controls.addEventListener('start', () => (touched = true))

  const resize = () => {
    const w = canvas.clientWidth
    const hgt = canvas.clientHeight
    if (!w || !hgt) return
    renderer.setSize(w, hgt, false)
    camera.aspect = w / hgt
    camera.updateProjectionMatrix()
  }
  resize()
  // First frame straight away, so the picture is there even before the animation loop starts.
  renderer.render(scene, camera)

  const clock = new THREE.Clock()
  let running = false
  const wu = built.water?.material.uniforms
  const frame = () => {
    const t = clock.getElapsedTime()
    if (motion) {
      if (wu) wu['time']!.value = t * 0.6
      if (!touched) place(built.azimuth + Math.sin(t * 0.08) * 0.15)
    }
    controls.update()
    renderer.render(scene, camera)
  }
  const start = () => {
    if (running) return
    running = true
    renderer.setAnimationLoop(frame)
  }
  const stop = () => {
    running = false
    renderer.setAnimationLoop(null)
  }

  // Only animate while the scene is on screen.
  const seen = new IntersectionObserver(([entry]) => (entry?.isIntersecting ? start() : stop()))
  seen.observe(canvas)
  const sized = new ResizeObserver(() => {
    resize()
    renderer.render(scene, camera)
  })
  sized.observe(canvas)

  return () => {
    stop()
    seen.disconnect()
    sized.disconnect()
    controls.dispose()
    stage.dispose()
  }
}
