# Demonstration provenance

The RGB viewer uses the recordings and the *-rgb.json metadata files without the action arrays. The original JSON files remain available for offline analysis. Practice mode runs separate C2R MuJoCo approximations. The native data is never scored as a simulated rollout.

- [RoboDojo-Benchmark/RoboDojo](https://huggingface.co/datasets/RoboDojo-Benchmark/RoboDojo/tree/main/data/RoboDojo), Apache-2.0. Files 10 and 11 are insert_key and deposit_coin, arx_x5 episode 0000000. Unchanged preview_video clips in head, left wrist and right wrist order. JSON contains the source instruction and HDF5 action/left_arm_joint_states, left_ee_joint_states, right_arm_joint_states and right_ee_joint_states, rounded to five decimals.
- [lerobot/libero](https://huggingface.co/datasets/lerobot/libero), Apache-2.0. Files 12 and 13 are episodes 431 and 434, task indices 10 and 13. Both camera streams are trimmed from chunk-000/file-011 at the episode timestamps, transcoded to H.264, with 106 frames at 10 Hz per clip. Action values come from data/chunk-000/file-155.parquet and are rounded to five decimals.
- [Apache License 2.0](../sim/LICENSE). Rights remain with the original authors. The teaching bundle contains recordings, extracted first and last frames and task descriptions.

## Practice assets

- [RoboDojo Geometry](https://huggingface.co/datasets/RoboDojo-Benchmark/RoboDojo/tree/main/Assets/Object/RoboDojo/Geometry) and [Rigid](https://huggingface.co/datasets/RoboDojo-Benchmark/RoboDojo/tree/main/Assets/Object/RoboDojo/Rigid) asset 00000 for key, key_slot, coin, piggy_bank. Converted USDZ surfaces to triangular meshes in Blender and adjusted materials, scale and mounting angle. Apache-2.0.
- [LIBERO assets](https://github.com/Lifelong-Robot-Learning/LIBERO/tree/master/libero/libero/assets), [MIT license](LIBERO-LICENSE.txt). Visual meshes for akita_black_bowl, plate and cream_cheese with resized JPEG textures from stable_scanned_objects and stable_hope_objects. MuJoCo collision proxies are separate.

## C2R practice demonstrations

Files `c2r-0.mp4` through `c2r-9.mp4` show local C2R simulator runs rendered with the browser's MuJoCo controller and Three.js camera at 10 fps. The videos include pauses for viewing. Each run passed the corresponding in-app completion or release check. The sorting recording shows the green lane, the handoff includes confirmation, and the corridor run shows a clear route. These are simulation demonstrations, separate from the four dataset recordings above.

The three `key-practice-*.mp4` clips show the head and both wrist views of the same successful C2R dual-arm practice sequence at 10 fps. The teaching pack for scene 11 uses that head clip, its first and last frames, and the practice instruction. The `10-*.mp4` files retain the original RoboDojo recordings for comparison.
