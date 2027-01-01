import type { CaseView } from "@/lib/case-view";

export type ApiAnswer =
  | { ok: true; view: CaseView }
  | { ok: false; error: string; message: string };

/** Talks to our own API. A JSON body or a form is sent as POST, nothing as GET. */
export async function send(path: string, body?: object | FormData): Promise<ApiAnswer> {
  try {
    const isForm = body instanceof FormData;
    const response = await fetch(path, {
      method: body ? "POST" : "GET",
      headers: body && !isForm ? { "Content-Type": "application/json" } : undefined,
      body: isForm ? body : body && JSON.stringify(body),
    });
    const data = await response.json();
    return response.ok
      ? { ok: true, view: data }
      : { ok: false, error: data.error, message: data.message };
  } catch {
    return { ok: false, error: "network", message: "Koneksi terputus. Coba lagi." };
  }
}
