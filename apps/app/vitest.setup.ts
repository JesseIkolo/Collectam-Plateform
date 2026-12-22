import "@testing-library/jest-dom/vitest";

// jsdom ne fournit pas ResizeObserver, dont la case à cocher (Radix) a besoin.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;
