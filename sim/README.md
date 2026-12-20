# C2R MuJoCo Teleop for GitHub Pages

Serve the branch root over HTTP. The main page runs locally in a modern browser with WebAssembly, WebGL 2 and DecompressionStream. The previous LivsynDive playground remains at [classic.html](../classic.html).

## Implementation

- The original ten MJCF scenes, manifest, Panda model and meshes come from the C2R-MuJoCo-Teleop archive. The controller in engine.js ports the Panda Jacobian IK, swept collision checks, gripper and simulation steps from mujoco_server.py. It retains the source's 18 cm proximity test and pose synchronization for held objects. This is assisted teleoperation. It does not evaluate force closure.
- view.js renders compiled geometry in Three.js, including camera-space depth. Lighting and framing differ from the Python renderer. The Livsyn wordmark on the workbench is visual only.
- feedback.js adds browser-side release checks and same-device operator inputs for sorting, handover and corridor interruptions. Tolerances use object origins in metres before opening, not a score from the Python server. The tests do not certify physical stability after release. The button task checks spring travel in order. The push task checks slider position after fingertip contact.
- To smoke-test scene 01 at the default step, press Right 8 times, Down Arrow 4 times, Shift 6 times and Q. Reset and press Q immediately to test an early release. Scene 02 uses Right once, Up Arrow 4 times, Shift 20 times, W, Space 6 times and Q.

## New examples and LivsynDive Web

The dataset tabs open a synchronized player with per-frame action readouts. See [recording sources](../data/README.md). Switching to practice loads a separate Panda workcell with the corresponding object meshes, adapted scales and simplified collision shapes. Robot, layout, motion planning and scores differ from the source benchmarks. The player does not run a live ARX X5 controller.

- RoboDojo [insert_key](https://github.com/RoboDojo-Benchmark/RoboDojo/blob/main/task/RoboDojo/tasks/insert_key.py) and [deposit_coin](https://github.com/RoboDojo-Benchmark/RoboDojo/blob/main/task/RoboDojo/tasks/deposit_coin.py) start with a held object and an inclined slot. Target wrist position is (420, −170, 310) mm. Roll, pitch and yaw in degrees are (+12, −15, −30) and (−18, +12, +24). Each measured wrist axis must be within 6 mm and each angle within 1.8° at release. The slot orientation is derived from the same rotation. The UI retains the release snapshot until the next movement.
- LIBERO-Goal [bowl on plate](https://github.com/Lifelong-Robot-Learning/LIBERO/blob/master/libero/libero/bddl_files/libero_goal/put_the_bowl_on_the_plate.bddl) and [cream cheese in bowl](https://github.com/Lifelong-Robot-Learning/LIBERO/blob/master/libero/libero/bddl_files/libero_goal/put_the_cream_cheese_in_the_bowl.bddl) use a 42 mm pickup radius and check both the release point and the simulated resting position.
- Each example includes a deterministic interruptible replay that calls the same controller as manual buttons. Replay is independent of model inference.
- LivsynDive Web uses the visual chat and bounded action loop from the C2R playground, adapted to six cameras, joint feedback and fourteen allowed operations. It has no access to OS input. Direct user API requests require an HTTPS provider with browser CORS support for Chat Completions. The optional screenshot contains simulation views or recorded frames. Demonstration input is sent only on explicit generation, including up to six sampled video frames. The key is held in memory. A separate localhost build supports Claude exclusively through a verified hhdc route.

## Controls and teaching

- The RUA buttons switch from the player to the active Panda practice state and execute the first action. Expand the recorded channels under the player to seek by the closest observed channel value. Seeking never commands the simulation.
- The terminal starts empty. Guide text in guide.js, scene state and the user request form the code-generation prompt. The reference script loads only on request and stays out of the model prompt. The browser accepts only the bounded calls in program.js.
- Load a demonstration to preview its instruction, first and last frames, and full main-camera video. Generate code for review or generate and execute in the simulator. With the optional current view enabled, the request contains up to nine images including the two endpoints and six intermediate samples. Loading a demo alone makes no model call.
- Use the operator controls for the inspection lane, handoff and pedestrian interruption. Escape stops a pending run. Run `node sim/check.mjs` from the branch root to test all reference programs, both lane choices and pose tolerances.

## Packaging and credits

- mujoco.js and the gzip-compressed engine.bin are the single-threaded JS and WASM files of [@mujoco/mujoco 3.17.0](https://github.com/google-deepmind/mujoco), Google DeepMind, [Apache 2.0](LICENSE).
- models-v5.bin is a gzip stream containing a little-endian uint32 header length, a UTF-8 JSON header with manifest and files, followed by the original file contents in order. Each files entry contains a relative path and its byte length. Paths are relative to mujoco_scenes. Includes the [Franka Emika Panda MJCF](https://github.com/google-deepmind/mujoco_menagerie/tree/main/franka_emika_panda) and meshes from MuJoCo Menagerie, [Apache 2.0](LICENSE).
- Three.js is distributed under its [MIT license](../THREE-LICENSE.txt).
