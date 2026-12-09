// The note text's size (malachite#52): a step of the usual size, for the editor and the Read view only (the
// interface keeps its size: that is the kit's interface scale). A setting of every Malachite window:
// `malachite.noteSize` in settings.json (the kit's schema, which takes these sizes).

export const NOTE_SIZES = [0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6];

/** The size `by` steps from `size`, held at the smallest and the largest. */
export const stepSize = (size: number, by: number) => {
  const i = NOTE_SIZES.indexOf(size);
  return NOTE_SIZES[Math.max(0, Math.min(NOTE_SIZES.length - 1, (i < 0 ? NOTE_SIZES.indexOf(1) : i) + by))];
};

/** The size and its steps, over the setting (`set` writes it). */
export const noteSizeKeys = (size: number, set: (size: number) => void) => ({
  size,
  bigger: () => set(stepSize(size, 1)),
  smaller: () => set(stepSize(size, -1)),
  usual: () => set(1),
});
