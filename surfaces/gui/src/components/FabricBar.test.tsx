import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FabricBar } from "./FabricBar";

// Hermetic fetch stub: records every call so a test can assert which login requests were sent.
type Call = { url: string; method: string; body: any };

function stubFetch() {
  const calls: Call[] = [];
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const method = (init?.method || "GET").toUpperCase();
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.includes("/api/auth/login")) {
      return { ok: true, json: async () => ({ access_token: "h.e30.s" }) } as Response;
    }
    if (url.includes("/personas")) {
      return { ok: true, json: async () => ({ personas: [] }) } as Response;
    }
    return { ok: true, json: async () => ({}) } as Response;
  });
  vi.stubGlobal("fetch", fn);
  return calls;
}

const logins = (calls: Call[]) => calls.filter((c) => c.url.includes("/api/auth/login"));

// In-memory storage with no fabric token, so the bar renders signed out.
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

describe("FabricBar", () => {
  beforeEach(() => {
    stubStorage();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("starts with empty username and password", () => {
    stubFetch();
    render(<FabricBar />);
    expect((screen.getByLabelText("username") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("password") as HTMLInputElement).value).toBe("");
  });

  it("refuses to sign in until both fields are filled", async () => {
    const calls = stubFetch();
    render(<FabricBar />);
    const user = screen.getByLabelText("username") as HTMLInputElement;
    const pass = screen.getByLabelText("password") as HTMLInputElement;
    const signIn = screen.getByRole("button", { name: "Sign in" }) as HTMLButtonElement;
    const attempt = async () => {
      fireEvent.click(signIn);
      fireEvent.keyDown(pass, { key: "Enter" });
      await new Promise((r) => setTimeout(r, 0));
    };

    // both empty
    expect(signIn.disabled).toBe(true);
    await attempt();
    // username only (a username of only spaces counts as empty)
    fireEvent.change(user, { target: { value: "   " } });
    fireEvent.change(pass, { target: { value: "s3cret" } });
    expect(signIn.disabled).toBe(true);
    await attempt();
    // password empty
    fireEvent.change(user, { target: { value: "alice" } });
    fireEvent.change(pass, { target: { value: "" } });
    expect(signIn.disabled).toBe(true);
    await attempt();

    expect(logins(calls)).toHaveLength(0);
  });

  it("signs in with only the typed identity", async () => {
    const calls = stubFetch();
    render(<FabricBar />);
    fireEvent.change(screen.getByLabelText("username"), { target: { value: "alice" } });
    fireEvent.change(screen.getByLabelText("password"), { target: { value: "s3cret" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy());
    const sent = logins(calls);
    expect(sent).toHaveLength(1);
    expect(sent[0].method).toBe("POST");
    expect(sent[0].body).toEqual({ username: "alice", password: "s3cret" });
  });

  it("never logs the credentials", async () => {
    stubFetch();
    const spies = (["log", "info", "warn", "error"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    render(<FabricBar />);
    const pass = screen.getByLabelText("password") as HTMLInputElement;
    expect(pass.type).toBe("password");
    fireEvent.change(screen.getByLabelText("username"), { target: { value: "alice-7731" } });
    fireEvent.change(pass, { target: { value: "pw-9QxZ" } });
    fireEvent.keyDown(pass, { key: "Enter" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy());

    const logged = spies.flatMap((s) => s.mock.calls).map((args) => args.map(String).join(" "));
    for (const line of logged) {
      expect(line).not.toContain("alice-7731");
      expect(line).not.toContain("pw-9QxZ");
    }
  });
});
