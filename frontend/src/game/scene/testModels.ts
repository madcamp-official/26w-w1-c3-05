import { readFileSync } from "node:fs";
import type { Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/** 테스트에서만 쓴다. 브라우저 없이 캐릭터 모델을 읽는다. */
export async function loadModel(body: "man" | "woman"): Promise<Object3D> {
  const file = readFileSync(`public/models/musician-${body}.glb`);
  const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer;
  return (await new GLTFLoader().parseAsync(buffer, "")).scene;
}
