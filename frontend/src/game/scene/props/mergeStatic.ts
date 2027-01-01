import { type BufferGeometry, Group, type Material, Mesh, type Object3D } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * 움직이지 않는 부품을 재질별로 한 덩어리로 합친다.
 * 악기 하나가 부품 수십 개라, 그대로 두면 단원 수만큼 그리기 호출이 쌓인다.
 */
export function mergeStatic(source: Object3D): Group {
  source.updateMatrixWorld(true);
  const toLocal = source.matrixWorld.clone().invert();
  const byMaterial = new Map<Material, BufferGeometry[]>();
  source.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    // 부품마다 가진 속성이 다르면 합칠 수 없다. 단색 재질만 쓰므로 위치와 법선만 남긴다
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name);
    g.applyMatrix4(toLocal.clone().multiply(mesh.matrixWorld));
    const material = mesh.material as Material;
    byMaterial.set(material, [...(byMaterial.get(material) ?? []), g]);
  });
  const merged = new Group();
  merged.scale.copy(source.scale);
  byMaterial.forEach((parts, material) => {
    const mesh = new Mesh(mergeGeometries(parts), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    merged.add(mesh);
  });
  return merged;
}

/** 한 번만 만들고, 이후에는 형상을 공유하는 복제본을 준다. */
export function shared(build: () => Object3D): () => Group {
  let template: Group | null = null;
  return () => (template ??= mergeStatic(build())).clone();
}
