# C2R MuJoCo Teleop for GitHub Pages

Serve the branch root over HTTP. The main page runs locally in a modern browser with WebAssembly, WebGL 2 and DecompressionStream. The previous LivsynDive playground remains at [classic.html](../classic.html).

## Implementation

- The ten MJCF scenes, manifest, Panda model and meshes come from the C2R-MuJoCo-Teleop archive. The controller in engine.js ports the Panda Jacobian IK, swept collision checks, gripper and simulation steps from mujoco_server.py. It retains the source's 18 cm proximity test and pose synchronization for held objects. This is assisted teleoperation, not a force-closure benchmark.
- view.js renders compiled geometry in Three.js, including camera-space depth. Lighting and framing differ from the Python renderer. The Livsyn wordmark on the workbench is visual only.
- feedback.js adds browser-side release checks and same-device operator inputs for sorting, handover and corridor interruptions. Tolerances use object origins in metres before opening, not a score from the Python server. The tests do not certify physical stability after release. The button and pushing scenes remain manual.
- To smoke-test scene 01 at the default step, press Right 8 times, Down Arrow 4 times, Shift 6 times and Q. Reset and press Q immediately to test an early release. Scene 02 uses Right once, Up Arrow 4 times, Shift 20 times, W, Space 6 times and Q.

## Packaging and credits

- mujoco.js and the gzip-compressed engine.bin are the single-threaded JS and WASM files of [@mujoco/mujoco 3.17.0](https://github.com/google-deepmind/mujoco), Google DeepMind, [Apache 2.0](LICENSE).
- models.bin is a gzip stream containing a little-endian uint32 header length, a UTF-8 JSON header with manifest and files, followed by the original file contents in order. Each files entry contains a relative path and its byte length. Paths are relative to mujoco_scenes. Includes the [Franka Emika Panda MJCF](https://github.com/google-deepmind/mujoco_menagerie/tree/main/franka_emika_panda) and meshes from MuJoCo Menagerie, [Apache 2.0](LICENSE).
- Three.js is distributed under its [MIT license](../THREE-LICENSE.txt).
