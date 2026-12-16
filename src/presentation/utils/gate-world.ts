/**
 * 闸口舞台。把原画沿地平线分成远景与有起伏的透视地面。
 * 地面网格按初始相机反投影取 UV，近处具有深度，镜头移动时产生视差。
 * Three 仅在进入样板时异步加载。所有 GPU 资源归单次观战持有。
 */
import {
  AmbientLight,
  BufferGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PerspectiveCamera,
  PointLight,
  Scene,
  SRGBColorSpace,
  Texture,
  WebGLRenderer,
} from 'three'

export function createWorld(canvas: HTMLCanvasElement, image: HTMLImageElement) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' })
  if (!gl) return null
  const renderer = new WebGLRenderer({ canvas, context: gl, alpha: false, antialias: false })
  const scene = new Scene()
  const camera = new PerspectiveCamera(50, 1, 0.1, 45)
  const map = new Texture(image)
  map.colorSpace = SRGBColorSpace
  map.needsUpdate = true
  const horizon = 0.429
  const half = Math.tan((camera.fov * Math.PI) / 360)
  const types = [
    new MeshBasicMaterial({ map, side: DoubleSide }),
    new MeshLambertMaterial({ map, side: DoubleSide }),
  ]
  function buildSurface(floor: boolean) {
    const columns = floor ? 48 : 1
    const rows = floor ? 36 : 1
    const xyz: number[] = [],
      uv: number[] = [],
      faces: number[] = []
    for (let row = 0; row <= rows; row++) {
      const v = floor ? horizon + (1 - horizon) * (row / rows) : horizon * row
      for (let col = 0; col <= columns; col++) {
        const u = col / columns
        const ripple = 0.016 * Math.sin(col * 5.3 + row) * Math.sin(row * 2.9)
        const depth = floor ? 12 / (1 + 3.4 * (v - horizon)) + (row ? ripple : 0) : 12
        xyz.push((2 * u - 1) * half * depth, (1 - 2 * v) * half * depth, -depth)
        uv.push(u, 1 - v)
        const i = row * (columns + 1) + col
        if (row && col) faces.push(i - columns - 2, i - 1, i, i - columns - 2, i, i - columns - 1)
      }
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(xyz, 3))
    geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    geo.setIndex(faces)
    geo.computeVertexNormals()
    const mesh = new Mesh(geo, types[floor ? 1 : 0])
    scene.add(mesh)
    return mesh
  }
  const gate = buildSurface(false)
  const ground = buildSurface(true)
  const sun = new DirectionalLight(0xffdfa5, 1.1)
  sun.position.set(-3, 6, -1)
  const light = new PointLight(0xffd583, 0, 5)
  scene.add(new AmbientLight(0xf7f4ff, 2.3), sun, light)
  let width = 0,
    height = 0
  let resting = false
  return {
    draw(
      w: number,
      h: number,
      shiftX: number,
      shiftY: number,
      zoom: number,
      fx: number,
      fy: number,
      color: string,
      power: number,
    ) {
      // 镜头与点光源都静止时复用画布上已有的地面。前景角色仍独立逐帧绘制。
      const still = !shiftX && !shiftY && !zoom && !power
      if (still && resting && width === w && height === h) return
      resting = still
      if (width !== w || height !== h) {
        width = w
        height = h
        renderer.setSize(w, h, false)
        camera.aspect = w / h
        gate.scale.x = ground.scale.x = camera.aspect
      }
      camera.zoom = 1.054 + zoom
      camera.position.set(-shiftX * camera.aspect * 4, shiftY * 4, 0)
      camera.updateProjectionMatrix()
      const z = 12 / (1 + 3.4 * (Math.max(horizon, fy) - horizon))
      light.position.set((2 * fx - 1) * half * z * camera.aspect, (1 - 2 * fy) * half * z + 0.8, -z)
      light.color.set(color)
      light.intensity = power * 8
      renderer.render(scene, camera)
    },
    dispose() {
      gate.geometry.dispose()
      ground.geometry.dispose()
      types.forEach((material) => material.dispose())
      map.dispose()
      renderer.dispose()
    },
  }
}
