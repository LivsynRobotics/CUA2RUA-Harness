## Packaging and credits

- mujoco.js and the gzip-compressed engine.bin are the single-threaded JS and WASM files of [@mujoco/mujoco 3.17.0](https://github.com/google-deepmind/mujoco), Google DeepMind, [Apache 2.0](LICENSE).
- models-v5.bin is a gzip stream containing a little-endian uint32 header length, a UTF-8 JSON header with manifest and files, followed by the original file contents in order. Each files entry contains a relative path and its byte length. Paths are relative to mujoco_scenes. Includes the [Franka Emika Panda MJCF](https://github.com/google-deepmind/mujoco_menagerie/tree/main/franka_emika_panda) and meshes from MuJoCo Menagerie, [Apache 2.0](LICENSE).
- Three.js is distributed under its [MIT license](../THREE-LICENSE.txt).
