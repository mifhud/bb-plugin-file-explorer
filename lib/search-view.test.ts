import assert from "node:assert/strict";
import { test } from "node:test";
import {
  readStoredSearchView,
  SEARCH_VIEW_STORAGE_KEY,
  writeStoredSearchView,
} from "./search-view";

function withStorage(run: (values: Map<string, string>) => void): void {
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
    },
  });
  try {
    run(values);
  } finally {
    if (previousStorage) Object.defineProperty(globalThis, "localStorage", previousStorage);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
}

test("search view defaults to the list layout", () => {
  withStorage(() => {
    assert.equal(readStoredSearchView(), "list");
  });
});

test("search view round-trips the saved layout", () => {
  withStorage((values) => {
    writeStoredSearchView("tree");
    assert.equal(values.get(SEARCH_VIEW_STORAGE_KEY), "tree");
    assert.equal(readStoredSearchView(), "tree");
    writeStoredSearchView("list");
    assert.equal(readStoredSearchView(), "list");
  });
});

test("an unknown stored value falls back instead of leaking through", () => {
  withStorage((values) => {
    values.set(SEARCH_VIEW_STORAGE_KEY, "grid");
    assert.equal(readStoredSearchView(), "list");
  });
});
