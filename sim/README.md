# C2R MuJoCo Teleop for GitHub Pages

Serve the branch root over HTTP. The main page runs locally in a modern browser with WebAssembly, WebGL 2 and DecompressionStream. The previous LivsynDive playground remains at [classic.html](../classic.html).

## Implementation

- The original ten MJCF scenes, manifest, Panda model and meshes come from the C2R-MuJoCo-Teleop archive. The controller in engine.js ports the Panda Jacobian IK, swept collision checks, gripper and simulation steps from mujoco_server.py. It retains the source's 18 cm proximity test and pose synchronization for held objects. This is assisted teleoperation. It does not evaluate force closure.
- view.js renders compiled geometry in Three.js, in RGB. Lighting and framing differ from the Python renderer. The Livsyn wordmark on the workbench is visual only.
- feedback.js adds browser-side release checks and same-device operator inputs for sorting, handover and corridor interruptions. Scene 01 uses the original cup mesh and collision geometry. Off-centre landings within its inner walls count. After one simulated second the bit tip must be inside the cup. Release height is unrestricted. Other release checks use the object origin immediately before opening unless otherwise noted. The button task checks spring travel in order. The push task checks slider position after fingertip contact.
- To smoke-test scene 01 at the default step, press Right 8 times, Down Arrow 4 times and Q. No descent is needed. Reset and press Q immediately to test an early release. Scene 02 uses Right once, Up Arrow 4 times, Shift 20 times, W, Space 6 times and Q.

## New examples and LivsynDive Web

The dataset tabs open a synchronized player with recorded RGB videos. See [recording sources](../data/README.md). Switching to practice loads a separate Panda workcell with the corresponding object meshes, adapted scales and simplified collision shapes. Robot, layout, motion planning and scores differ from the source benchmarks. The player does not run a live ARX X5 controller.

- RoboDojo [insert_key](https://github.com/RoboDojo-Benchmark/RoboDojo/blob/main/task/RoboDojo/tasks/insert_key.py) and [deposit_coin](https://github.com/RoboDojo-Benchmark/RoboDojo/blob/main/task/RoboDojo/tasks/deposit_coin.py) start with a held object and an inclined slot. Target wrist position is (420, −170, 310) mm. Roll, pitch and yaw in degrees are (+12, −15, −30) and (−18, +12, +24). Each measured wrist axis must be within 6 mm and each angle within 1.8° at release. The slot orientation is derived from the same rotation. These internal checks do not enter the CUA prompt.
- LIBERO-Goal [bowl on plate](https://github.com/Lifelong-Robot-Learning/LIBERO/blob/master/libero/libero/bddl_files/libero_goal/put_the_bowl_on_the_plate.bddl) and [cream cheese in bowl](https://github.com/Lifelong-Robot-Learning/LIBERO/blob/master/libero/libero/bddl_files/libero_goal/put_the_cream_cheese_in_the_bowl.bddl) use a 42 mm pickup radius and check both the release point and the simulated resting position.
## LivsynDive and the RGB boundary

Use an up-to-date desktop Chrome with [HTML-in-Canvas](https://developer.chrome.com/blog/html-in-canvas) support for CUA. Start a task to paint the visible workspace and its RGB camera views in the page itself. No screen or tab sharing prompt is required. Unsupported browsers show a compatibility message and can still use manual controls. The app stops on Escape, manual takeover or a visibility change.

The assistant receives the visible page screenshot with the chat dock covered, the current user task, general controls and this run’s own actions and notes. This is visual interaction with the rendered UI, including visible task descriptions and results. The simulator retains the physics state for rendering and scoring. The model request has no simulator state, action trace, depth buffer, DOM text, element geometry, answer script or raw attachments. The terminal accepts bounded simulator commands and rejects state queries. Use 查看输入 after a turn to inspect the last outbound screenshot and prompt.

The agent returns normalized pointer coordinates or text for the focused editor. The page hit-tests the point, checks that the target is allowed, dispatches pointer events and inserts text through the browser editing interface. Human confirmations, credentials, navigation, the OS and file selection stay out of reach. Each step gets a fresh frame. The local Mac build offers Claude via hhdc or Codex via the installed ChatGPT CLI. GitHub Pages requires a user-configured vision model and a CORS-enabled HTTPS endpoint. Choose Codex for the Responses API or the other providers for Chat Completions. The public page cannot use a desktop login.

Download the teaching ZIP, unpack it and drag files from one task into the teaching panel. Text, stills, a player and six preview frames appear locally. Only content visible on screen is included in the next screenshot. No raw files are posted. Use `node sim/check.mjs` to check simulation loading, pose tolerances and terminal restrictions.

## Packaging and credits

- mujoco.js and the gzip-compressed engine.bin are the single-threaded JS and WASM files of [@mujoco/mujoco 3.17.0](https://github.com/google-deepmind/mujoco), Google DeepMind, [Apache 2.0](LICENSE).
- models-v5.bin is a gzip stream containing a little-endian uint32 header length, a UTF-8 JSON header with manifest and files, followed by the original file contents in order. Each files entry contains a relative path and its byte length. Paths are relative to mujoco_scenes. Includes the [Franka Emika Panda MJCF](https://github.com/google-deepmind/mujoco_menagerie/tree/main/franka_emika_panda) and meshes from MuJoCo Menagerie, [Apache 2.0](LICENSE).
- Three.js is distributed under its [MIT license](../THREE-LICENSE.txt).
