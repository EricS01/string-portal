# String Portal

Pinch your fingers together, pull a glowing string out of thin air, and open it into a portal.
Inside, you turn into a glossy digital version of yourself.

It runs in your browser with a normal webcam. No headset, no gloves, no account.

![String Portal demo, played by the built-in simulation](docs/preview.gif)

**You don't need to know how to code.** Download it, double-click, and allow your camera:
[get your own copy](#get-your-own-copy).

---

## What you need

- A laptop or desktop with a webcam. Phones are not supported yet.
- The latest **Chrome** or **Edge**.
- An internet connection. The first start downloads about 60 MB, so give it a minute.

It was built and tested on a Mac with an M1 Pro chip. Older computers may run it slowly.

**Your privacy:** the video is processed on your own computer. It is never uploaded or saved, unless
you press **V** to save a clip for yourself.

---

## Get your own copy

1. Click the green **Code** button at the top of this page, then **Download ZIP**.
2. Unzip it. On Windows, right-click it and choose **Extract All**.
3. Start it:
   - **Mac:** right-click **start-mac.command** and choose **Open**. If macOS blocks it, go to
     **System Settings → Privacy & Security**, scroll down and click **Open Anyway**.
   - **Windows:** double-click **start-windows**. It needs [Python](https://www.python.org/downloads/).
4. Your browser opens. Press **Start camera**. Keep the small window open while you use it.

Opening `index.html` directly does not work: browsers block camera apps that are opened as plain files.

---

## The moves

| Step | What to do |
|---|---|
| **1. Make the string** | Pinch thumb and index finger on both hands. Touch the two pinches together, then pull apart. |
| **2. Let go** | Open your fingers. The string stays in the air. |
| **3. Open the portal** | Hold one hand above the string and one below. Pause until the string shivers, then pull your hands apart. |
| **4. Turn it** | Hold flat hands on the left and right of the portal, pause, then turn them like a steering wheel. Hold still for a moment and the box stays put. To turn it again, take your hands away first. |
| **5. Shut it** | With flat hands on both sides, push them toward each other. It starts closing while your hands are still just outside the box. Pull apart before it shuts to reopen it. |

| Key | What it does |
|---|---|
| **H** | Hide the instructions (good for recording) |
| **T** | Show or hide the bottom bar |
| **V** | Start or stop saving a video |
| **R** | Start over |
| **M** | Flip the picture like a mirror |
| **D** | Show or hide the dots and lines on your hands |

You can also drop a video file onto the page to use it instead of your webcam.

### Tips

- Sit back far enough that both hands fit in the picture with some room to spare.
- Good light on your hands and face helps more than anything else.
- Turn your palms toward the camera for steps 4 and 5.

---

## Make it yours

Change a number, save, and reload the page.

| To change | Edit |
|---|---|
| The color of the digital you | `ramp` in `src/digital.js` |
| The size of the grid on your face | `wrap/vec2(4.6,.60)` in `src/digital.js` |
| The colors of the string | `PALETTE` in `src/glow.js` |
| The dots and lines on your hands | `COLOR` and the sizes in `src/tracking.js` |
| How long the string wobbles | `DAMP` in `src/string.js` (higher settles sooner) |
| How easily the gestures trigger | the numbers at the top of `src/portal.js` and `src/hands.js` |

---

## Troubleshooting

**The camera does not start.** Click the camera icon in the address bar and allow it, then reload. Close
other apps that use the camera, such as Zoom.

**The string does not appear.** Dots should sit on your hands (press **D** if you turned them off), with a big
white dot where you pinch.
If they don't, add light or move back a little.

**The inside of the portal stays black.** Your browser may not support WebGPU. Use the latest Chrome or Edge.

**It is slow.** Close other tabs and plug in your laptop.

---

## How it works

- **Hands and face:** [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/guide) finds 21 points on
  each hand and 468 on your face.
- **String:** a damped wave equation, like a real plucked string.
- **Shape:** [Depth Anything V2 Small](https://huggingface.co/onnx-community/depth-anything-v2-small) estimates
  how far away everything is, which separates you from the room and gives the surface its form.
- **Look:** WebGL shaders wrap a grid around the tracked face and light it.

Plain JavaScript, with no build step. Test the gestures with `node tests/gestures.mjs` (Node 22 or newer).

---

## License

[MIT](LICENSE): free to use, change and share, including commercially. Keep the copyright notice.

This project uses work by others under the [Apache License 2.0](LICENSE-APACHE-2.0.txt): MediaPipe (including
`models/hand_landmarker.task` and the face layout in `src/face-mesh.js`), Transformers.js and Depth
Anything V2 Small.

Made by [Eric Samuel](https://ericsamuel.dev).
