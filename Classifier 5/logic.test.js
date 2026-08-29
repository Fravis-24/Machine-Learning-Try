const {
  getTopPrediction,
  formatPredictionLabel,
  createDetectionCounter,
  formatDuration,
  computeHourlyRate,
} = require("./logic");

describe("getTopPrediction", () => {
  test("returns the single prediction when only one is given", () => {
    const predictions = [{ className: "Cat", probability: 0.42 }];
    expect(getTopPrediction(predictions)).toEqual({ className: "Cat", probability: 0.42 });
  });

  test("returns the prediction with the highest probability", () => {
    const predictions = [
      { className: "Cat", probability: 0.1 },
      { className: "Dog", probability: 0.85 },
      { className: "Bird", probability: 0.05 },
    ];
    expect(getTopPrediction(predictions)).toEqual({ className: "Dog", probability: 0.85 });
  });

  test("does not depend on the input order", () => {
    const ascending = [
      { className: "Bird", probability: 0.05 },
      { className: "Cat", probability: 0.1 },
      { className: "Dog", probability: 0.85 },
    ];
    const descending = [...ascending].reverse();
    expect(getTopPrediction(ascending)).toEqual(getTopPrediction(descending));
  });

  test("does not mutate the caller's original array", () => {
    const predictions = [
      { className: "Cat", probability: 0.1 },
      { className: "Dog", probability: 0.85 },
    ];
    const originalOrder = [...predictions];
    getTopPrediction(predictions);
    expect(predictions).toEqual(originalOrder);
  });

  test("handles a tie by returning one of the tied predictions", () => {
    const predictions = [
      { className: "Cat", probability: 0.5 },
      { className: "Dog", probability: 0.5 },
    ];
    const result = getTopPrediction(predictions);
    expect(result.probability).toBe(0.5);
    expect(["Cat", "Dog"]).toContain(result.className);
  });

  test("throws on an empty array", () => {
    expect(() => getTopPrediction([])).toThrow();
  });

  test("throws on non-array input", () => {
    expect(() => getTopPrediction(null)).toThrow();
    expect(() => getTopPrediction(undefined)).toThrow();
    expect(() => getTopPrediction("not an array")).toThrow();
  });
});

describe("formatPredictionLabel", () => {
  test("formats probability as a whole-number percentage", () => {
    expect(formatPredictionLabel({ className: "Dog", probability: 0.8734 })).toBe("Dog: 87%");
  });

  test("handles 0% and 100%", () => {
    expect(formatPredictionLabel({ className: "Cat", probability: 0 })).toBe("Cat: 0%");
    expect(formatPredictionLabel({ className: "Cat", probability: 1 })).toBe("Cat: 100%");
  });

  test("rounds to the nearest whole percent", () => {
    expect(formatPredictionLabel({ className: "Cat", probability: 0.004 })).toBe("Cat: 0%");
    expect(formatPredictionLabel({ className: "Cat", probability: 0.006 })).toBe("Cat: 1%");
  });

  test("includes the class name verbatim, including spaces/special characters", () => {
    expect(formatPredictionLabel({ className: "Golden Retriever", probability: 0.5 })).toBe(
      "Golden Retriever: 50%"
    );
  });

  test("throws when prediction is missing or malformed", () => {
    expect(() => formatPredictionLabel(null)).toThrow();
    expect(() => formatPredictionLabel(undefined)).toThrow();
    expect(() => formatPredictionLabel({ className: "Cat" })).toThrow();
    expect(() => formatPredictionLabel({ className: "Cat", probability: "0.5" })).toThrow();
  });
});

describe("createDetectionCounter", () => {
  test("counts a single sustained detection once", () => {
    const counter = createDetectionCounter({ threshold: 0.75, confirmFrames: 3 });
    const results = [
      counter.update({ className: "Car", probability: 0.9 }),
      counter.update({ className: "Car", probability: 0.9 }),
      counter.update({ className: "Car", probability: 0.9 }), // confirms on this frame
      counter.update({ className: "Car", probability: 0.9 }),
      counter.update({ className: "Car", probability: 0.9 }),
    ];
    expect(results.filter((r) => r.counted)).toHaveLength(1);
    expect(counter.getCounts()).toEqual({ Car: 1 });
  });

  test("does not count until confirmFrames consecutive frames are reached", () => {
    const counter = createDetectionCounter({ threshold: 0.75, confirmFrames: 5 });
    counter.update({ className: "Car", probability: 0.9 });
    counter.update({ className: "Car", probability: 0.9 });
    const result = counter.update({ className: "Car", probability: 0.9 });
    expect(result.counted).toBe(false);
    expect(counter.getCounts()).toEqual({});
  });

  test("counts two separate passes as two, when confidence drops between them", () => {
    const counter = createDetectionCounter({ threshold: 0.75, confirmFrames: 3, ignoreClasses: ["Background"] });
    const feed = [
      { className: "Car", probability: 0.9 },
      { className: "Car", probability: 0.9 },
      { className: "Car", probability: 0.9 }, // Car confirmed (count 1)
      { className: "Car", probability: 0.9 },
      { className: "Background", probability: 0.95 },
      { className: "Background", probability: 0.95 },
      { className: "Background", probability: 0.95 }, // background confirmed (gap)
      { className: "Car", probability: 0.9 },
      { className: "Car", probability: 0.9 },
      { className: "Car", probability: 0.9 }, // Car confirmed again (count 2)
    ];
    feed.forEach((p) => counter.update(p));
    expect(counter.getCounts()).toEqual({ Car: 2 });
  });

  test("ignores a configured background/none class", () => {
    const counter = createDetectionCounter({ threshold: 0.75, confirmFrames: 3, ignoreClasses: ["Background"] });
    const feed = [
      { className: "Background", probability: 0.99 },
      { className: "Background", probability: 0.99 },
      { className: "Background", probability: 0.99 },
      { className: "Background", probability: 0.99 },
    ];
    feed.forEach((p) => counter.update(p));
    expect(counter.getCounts()).toEqual({});
  });

  test("does not double-count a car that keeps being seen without a gap", () => {
    const counter = createDetectionCounter({ threshold: 0.75, confirmFrames: 3 });
    for (let i = 0; i < 30; i += 1) counter.update({ className: "Car", probability: 0.9 });
    expect(counter.getCounts()).toEqual({ Car: 1 });
  });

  test("a brief one-frame flicker below threshold does not cause a recount", () => {
    const counter = createDetectionCounter({ threshold: 0.75, confirmFrames: 3 });
    const feed = [
      { className: "Car", probability: 0.9 },
      { className: "Car", probability: 0.9 },
      { className: "Car", probability: 0.9 }, // confirmed, count 1
      { className: "Background", probability: 0.4 }, // one noisy frame, never confirmed
      { className: "Car", probability: 0.9 },
      { className: "Car", probability: 0.9 },
      { className: "Car", probability: 0.9 },
      { className: "Car", probability: 0.9 },
    ];
    feed.forEach((p) => counter.update(p));
    expect(counter.getCounts()).toEqual({ Car: 1 });
  });

  test("frames below the confidence threshold never confirm a detection", () => {
    const counter = createDetectionCounter({ threshold: 0.75, confirmFrames: 3 });
    for (let i = 0; i < 10; i += 1) counter.update({ className: "Car", probability: 0.5 });
    expect(counter.getCounts()).toEqual({});
  });

  test("a probability exactly at the threshold counts as confident", () => {
    const counter = createDetectionCounter({ threshold: 0.75, confirmFrames: 3 });
    for (let i = 0; i < 3; i += 1) counter.update({ className: "Car", probability: 0.75 });
    expect(counter.getCounts()).toEqual({ Car: 1 });
  });

  test("tracks multiple classes independently", () => {
    const counter = createDetectionCounter({ threshold: 0.75, confirmFrames: 3, ignoreClasses: ["Background"] });
    const feed = [
      { className: "Car", probability: 0.9 },
      { className: "Car", probability: 0.9 },
      { className: "Car", probability: 0.9 }, // Car: 1
      { className: "Background", probability: 0.95 },
      { className: "Background", probability: 0.95 },
      { className: "Background", probability: 0.95 },
      { className: "Bicycle", probability: 0.9 },
      { className: "Bicycle", probability: 0.9 },
      { className: "Bicycle", probability: 0.9 }, // Bicycle: 1
    ];
    feed.forEach((p) => counter.update(p));
    expect(counter.getCounts()).toEqual({ Car: 1, Bicycle: 1 });
  });

  test("getCounts returns a snapshot that mutation cannot corrupt", () => {
    const counter = createDetectionCounter({ threshold: 0.75, confirmFrames: 3 });
    for (let i = 0; i < 3; i += 1) counter.update({ className: "Car", probability: 0.9 });
    const snapshot = counter.getCounts();
    snapshot.Car = 999;
    expect(counter.getCounts()).toEqual({ Car: 1 });
  });

  test("reset clears counts and state", () => {
    const counter = createDetectionCounter({ threshold: 0.75, confirmFrames: 3 });
    for (let i = 0; i < 3; i += 1) counter.update({ className: "Car", probability: 0.9 });
    expect(counter.getCounts()).toEqual({ Car: 1 });
    counter.reset();
    expect(counter.getCounts()).toEqual({});
  });

  test("uses sensible defaults when no options are given", () => {
    const counter = createDetectionCounter();
    for (let i = 0; i < 5; i += 1) counter.update({ className: "Car", probability: 0.9 });
    expect(counter.getCounts()).toEqual({ Car: 1 });
  });
});

describe("formatDuration", () => {
  test("formats sub-minute durations as MM:SS", () => {
    expect(formatDuration(5000)).toBe("00:05");
  });

  test("formats multi-minute durations", () => {
    expect(formatDuration(90000)).toBe("01:30");
  });

  test("switches to HH:MM:SS past one hour", () => {
    expect(formatDuration(3661000)).toBe("01:01:01");
  });

  test("formats zero as 00:00", () => {
    expect(formatDuration(0)).toBe("00:00");
  });

  test("rounds down to the nearest whole second", () => {
    expect(formatDuration(1999)).toBe("00:01");
  });

  test("throws on negative input", () => {
    expect(() => formatDuration(-1)).toThrow();
  });

  test("throws on non-numeric input", () => {
    expect(() => formatDuration("30000")).toThrow();
    expect(() => formatDuration(NaN)).toThrow();
  });
});

describe("computeHourlyRate", () => {
  test("extrapolates a 30-minute count to an hourly rate", () => {
    expect(computeHourlyRate(15, 30 * 60 * 1000)).toBe(30);
  });

  test("returns 0 when no time has elapsed", () => {
    expect(computeHourlyRate(5, 0)).toBe(0);
  });

  test("rounds to the nearest whole number", () => {
    expect(computeHourlyRate(1, 7 * 60 * 1000)).toBe(9); // 1 per 7 min ≈ 8.57/hr
  });

  test("handles a zero count", () => {
    expect(computeHourlyRate(0, 60000)).toBe(0);
  });

  test("throws on non-numeric input", () => {
    expect(() => computeHourlyRate("5", 1000)).toThrow();
    expect(() => computeHourlyRate(5, "1000")).toThrow();
  });
});
