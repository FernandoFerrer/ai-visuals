// Logarithmic band extraction shared by the microphone-driven experiences.
export function frequencyRanges(context, analyser, bandCount) {
  const hzPerBin = context.sampleRate / analyser.fftSize;
  const upperHz = Math.min(15000, context.sampleRate * 0.48);
  const edge = (i) =>
    Math.round((40 * (upperHz / 40) ** (i / bandCount)) / hzPerBin);
  return Array.from({ length: bandCount }, (_, i) => {
    const first = Math.max(1, edge(i));
    const end = Math.min(
      analyser.frequencyBinCount,
      Math.max(first + 1, edge(i + 1)),
    );
    return [first, end];
  });
}

export function bandLevel(bins, first, end) {
  let peak = 0,
    total = 0;
  for (let bin = first; bin < end; bin++) {
    peak = Math.max(peak, bins[bin]);
    total += bins[bin];
  }
  // Keep narrow overtones visible in the wider logarithmic treble bands.
  const strength = (0.86 * peak + (0.14 * total) / (end - first)) / 255;
  return (Math.max(0, strength - 0.14) / 0.86) ** 1.05;
}
