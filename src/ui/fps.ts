// Frame rate counter, refreshed twice a second.
export function createFpsCounter(element: HTMLElement) {
  let frames = 0;
  let last = performance.now();

  return function tick(): void {
    frames++;
    const now = performance.now();
    if (now - last >= 500) {
      element.textContent = `${Math.round((frames * 1000) / (now - last))} fps`;
      frames = 0;
      last = now;
    }
  };
}
