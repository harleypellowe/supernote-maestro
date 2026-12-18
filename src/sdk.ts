import {PluginCommAPI, PluginFileAPI, type Element} from 'sn-plugin-lib';

/** The text of an error, or of anything else that was thrown. */
export const message = (e: unknown) =>
  e instanceof Error ? e.message : String(e);

/** Returns the result of an SDK call, or throws with the SDK's error message. */
export function unwrap<T>(response: unknown, action: string): T {
  const r = response as {
    success?: boolean;
    result?: T;
    error?: {code?: number; message?: string};
  } | null;
  if (!r?.success || r.result == null) {
    throw new Error(
      `${action} failed: ${r?.error?.message ?? 'no details'} (${
        r?.error?.code ?? '?'
      })`,
    );
  }
  return r.result;
}

/** The note and page that are open now. */
export async function openPage(): Promise<{notePath: string; page: number}> {
  return {
    notePath: unwrap<string>(
      await PluginCommAPI.getCurrentFilePath(),
      'Reading the note path',
    ),
    page: unwrap<number>(
      await PluginCommAPI.getCurrentPageNum(),
      'Reading the page number',
    ),
  };
}

/** Everything on a page of the saved note. Release the elements when done. */
export async function readPage({
  notePath,
  page,
}: {
  notePath: string;
  page: number;
}): Promise<Element[]> {
  const response = (await PluginFileAPI.getElements(page, notePath)) as {
    success?: boolean;
    result?: Element[] | null;
  } | null;
  // An empty page may have no list at all.
  return response?.success && !response.result
    ? []
    : unwrap<Element[]>(response, 'Reading the page');
}

/** Point data lives in a native cache until it is released. */
export function recycle(elements: Element[]) {
  elements.forEach(element => PluginCommAPI.recycleElement(element.uuid));
}
