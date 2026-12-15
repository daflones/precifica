import '@testing-library/jest-dom/vitest'

// jsdom não implementa IntersectionObserver — stub mínimo para motion/useInView
if (typeof globalThis.IntersectionObserver === 'undefined') {
  class IO {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return []
    }
  }
  // @ts-expect-error stub de teste
  globalThis.IntersectionObserver = IO
}
