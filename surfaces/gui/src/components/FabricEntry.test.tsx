import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FabricEntry } from "./FabricEntry";

// Hermetic fetch stub: records every call so the test can assert no login request was sent.
function stubFetch() {
  const urls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    urls.push(url);
    return { ok: true, json: async () => ({}) } as Response;
  }));
  return urls;
}

// In-memory storage with no fabric token, so the card renders signed out.
const store = new Map<string, string>();
function stubStorage() {
  store.clear();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => { store.clear(); },
    key: () => null,
    length: 0,
  } as Storage);
}

describe("FabricEntry", () => {
  beforeEach(() => {
    stubStorage();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("starts empty and refuses empty sign-in", async () => {
    const urls = stubFetch();
    render(<FabricEntry />);
    const user = screen.getByLabelText("username") as HTMLInputElement;
    const pass = screen.getByLabelText("password") as HTMLInputElement;
    const signIn = screen.getByRole("button", { name: "Sign in" }) as HTMLButtonElement;
    expect(user.value).toBe("");
    expect(pass.value).toBe("");
    expect(signIn.disabled).toBe(true);

    fireEvent.change(user, { target: { value: "alice" } });
    expect(signIn.disabled).toBe(true);
    fireEvent.click(signIn);
    fireEvent.keyDown(pass, { key: "Enter" });
    await new Promise((r) => setTimeout(r, 0));
    expect(urls.filter((u) => u.includes("/api/auth/login"))).toHaveLength(0);

    fireEvent.change(pass, { target: { value: "s3cret" } });
    expect(signIn.disabled).toBe(false);
  });
});
