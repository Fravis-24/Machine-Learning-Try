// logic.js
// Pure, testable logic extracted from the classifier's predict() step in index.html.
// Keeping this separate from the DOM/webcam/model code lets it be unit tested directly.

/**
 * Returns the prediction with the highest probability.
 * Mirrors: prediction.sort((a, b) => b.probability - a.probability); prediction[0]
 * @param {Array<{className: string, probability: number}>} predictions
 * @returns {{className: string, probability: number}}
 */
function getTopPrediction(predictions) {
  if (!Array.isArray(predictions) || predictions.length === 0) {
    throw new Error("getTopPrediction requires a non-empty array of predictions");
  }
  // Sort a copy so we don't mutate the caller's array as a side effect
  const sorted = [...predictions].sort((a, b) => b.probability - a.probability);
  return sorted[0];
}

/**
 * Formats a prediction into the label string shown in the UI.
 * Mirrors: `${prediction[0].className}: ${(prediction[0].probability * 100).toFixed(0)}%`
 * @param {{className: string, probability: number}} prediction
 * @returns {string}
 */
function formatPredictionLabel(prediction) {
  if (!prediction || typeof prediction.probability !== "number") {
    throw new Error("formatPredictionLabel requires a prediction with a numeric probability");
  }
  return `${prediction.className}: ${(prediction.probability * 100).toFixed(0)}%`;
}

/**
 * Creates a debounced event counter for a stream of per-frame top predictions.
 *
 * Why this exists: model.predict() fires many times per second, and a single
 * car sitting in frame for 2 seconds would otherwise get counted dozens of
 * times. This requires `confirmFrames` consecutive frames above `threshold`
 * before a class is considered "present", and only counts again once the
 * feed drops back to "nothing confidently detected" (or a different class)
 * and then returns — one count per pass, not one count per frame.
 *
 * @param {Object} [options]
 * @param {number} [options.threshold=0.75] - min confidence to count a class as "detected"
 * @param {number} [options.confirmFrames=5] - consecutive frames needed to confirm a detection
 * @param {string[]} [options.ignoreClasses=[]] - class names that should never be counted
 *   (e.g. a trained "Background"/"None" class)
 */
function createDetectionCounter(options = {}) {
  const { threshold = 0.75, confirmFrames = 5, ignoreClasses = [] } = options;

  let counts = {};
  let currentClass = null; // last CONFIRMED state: a class name, or null ("nothing detected")
  let candidateClass = null;
  let candidateStreak = 0;

  function update(prediction) {
    const isConfident =
      !!prediction &&
      typeof prediction.probability === "number" &&
      prediction.probability >= threshold &&
      !ignoreClasses.includes(prediction.className);

    const effectiveClass = isConfident ? prediction.className : null;

    if (effectiveClass === candidateClass) {
      candidateStreak += 1;
    } else {
      candidateClass = effectiveClass;
      candidateStreak = 1;
    }

    let counted = false;

    if (candidateStreak >= confirmFrames && candidateClass !== currentClass) {
      currentClass = candidateClass;
      if (currentClass !== null) {
        counts[currentClass] = (counts[currentClass] || 0) + 1;
        counted = true;
      }
    }

    return { counted, class: currentClass, counts: { ...counts } };
  }

  function getCounts() {
    return { ...counts };
  }

  function reset() {
    counts = {};
    currentClass = null;
    candidateClass = null;
    candidateStreak = 0;
  }

  return { update, getCounts, reset };
}

/**
 * Formats milliseconds as MM:SS, or HH:MM:SS once an hour is reached.
 * @param {number} ms
 * @returns {string}
 */
function formatDuration(ms) {
  if (typeof ms !== "number" || Number.isNaN(ms) || ms < 0) {
    throw new Error("formatDuration requires a non-negative number of milliseconds");
  }
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Extrapolates a count over an elapsed window to an estimated hourly rate.
 * @param {number} count
 * @param {number} elapsedMs
 * @returns {number}
 */
function computeHourlyRate(count, elapsedMs) {
  if (typeof count !== "number" || typeof elapsedMs !== "number") {
    throw new Error("computeHourlyRate requires numeric count and elapsedMs");
  }
  if (elapsedMs <= 0) return 0;
  return Math.round((count / elapsedMs) * 3600000);
}

// Support both browser <script> usage and Node/Jest usage
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    getTopPrediction,
    formatPredictionLabel,
    createDetectionCounter,
    formatDuration,
    computeHourlyRate,
  };
}
