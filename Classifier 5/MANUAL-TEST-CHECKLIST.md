# Manual test checklist — Real-Time Classifier

`logic.js` (sorting + label formatting) is covered by automated Jest tests in
`logic.test.js`. Everything below depends on real hardware, network, or browser
permissions, so it has to be checked by hand on an actual device.

## 1. Model loading
- [ ] Open the deployed page. The button is enabled and says "Start Camera."
- [ ] Tap "Start Camera." Status text shows "Loading model..." briefly.
- [ ] Open `<your-model-url>model.json` directly in a browser tab first —
      confirm it returns JSON, not a 404, before testing the app itself.
- [ ] If the model URL is wrong/unreachable, status text shows a readable
      error (not a blank screen), and the button re-enables so you can retry.

## 2. Camera permission
- [ ] On first launch, the browser's camera-permission prompt appears.
- [ ] **Allow**: status text clears, live video appears in the webcam box.
- [ ] **Deny**: status text shows a readable error, button re-enables.

## 3. Back camera (mobile only)
- [ ] On a phone, "Start Camera" opens the **back** camera by default.
- [ ] On a device/browser where `facingMode: "environment"` isn't supported,
      status text shows "Back camera unavailable, using default camera..."
      and the app still starts (falls back rather than freezing).

## 4. Live prediction
- [ ] Once the camera is running, the label under the video updates
      continuously (not stuck on one value).
- [ ] Point the camera at each class the model was trained on — the label
      shows the expected class name and a plausible confidence %.
- [ ] Confidence is shown as a whole number with a `%` sign (e.g. `Dog: 87%`).

## 5. Deployment target
- [ ] **Vercel**: page loads over HTTPS, camera permission prompt appears
      (HTTPS is required for `getUserMedia` — this should just work).
- [ ] **GitHub Pages**: file is committed as `index.html` at the repo root
      (or `/docs`), Pages is enabled in repo Settings, and the published
      `https://<user>.github.io/<repo>/` URL loads correctly.
- [ ] Test on the actual phone you intend to use, not just desktop Chrome —
      mobile Safari and Chrome handle camera permissions differently.

## 6. Error recovery
- [ ] If something fails mid-init (bad model URL, denied permission), the
      "Start Camera" button is clickable again — you're not stuck needing
      to refresh the page.

## 7. Counting session
`createDetectionCounter`, `formatDuration`, and `computeHourlyRate` are
covered by 24 automated Jest tests against simulated prediction sequences.
These checks are for the parts only a real camera and real traffic can verify.

- [ ] After the camera starts, a "Session length (minutes)" box, a
      "Start Counting" button, and a class/count table appear.
- [ ] The count table lists every class from your Teachable Machine model
      (check it matches what you trained), except any you listed in
      `IGNORE_CLASSES` in the code (e.g. a "Background" class).
- [ ] Tap "Start Counting." The timer counts down from your chosen duration.
- [ ] Walk the route and watch one real car pass fully through frame:
      the "Car" count increases by exactly 1 (not 0, not several).
- [ ] Two cars passing back-to-back with a visible gap between them are
      counted as 2, not 1.
- [ ] A car that pauses in frame (e.g. stopped at a light) is **not**
      recounted repeatedly while it sits there.
- [ ] Letting the timer reach 00:00 automatically stops the session and
      shows a summary line with each class's total and an estimated
      per-hour rate.
- [ ] Tapping "Stop Counting" mid-session ends it early and still shows
      an accurate summary based on actual elapsed time.
- [ ] "Reset" zeroes all counts and the timer without needing to restart
      the camera.

### Known accuracy limits (not bugs — inherent to this approach)
- **One label per frame.** Teachable Machine's image model classifies the
  whole frame, not individual objects. If two vehicles are in frame at the
  same time, this will likely register as one detection, not two.
- **Needs a "gap" to tell passes apart.** If your model has no trained
  "Background"/"empty street" class, the classifier will always confidently
  pick one of your trained classes, even when nothing is there — the debounce
  logic can't detect a gap it never sees. **Training a "Background" class
  (photos of the empty street) is strongly recommended** for accurate counts.
- **Threshold/timing may need tuning per location.** Lighting, camera angle,
  and vehicle speed all affect how confidently and how long the model sees
  each vehicle. If you're getting missed or doubled counts, adjust
  `CONFIDENCE_THRESHOLD` (lower = more sensitive, more false positives) or
  `CONFIRM_FRAMES` (lower = faster to confirm, more sensitive to flicker) near
  the top of the script.
