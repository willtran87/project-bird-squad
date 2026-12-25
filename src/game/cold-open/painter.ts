import type { Order, Print } from './pixel/film-frame';
import { PH, PW } from './pixel/frame';

const OPEN_TIMEOUT_MS = 10_000, BUILD_TIMEOUT_MS = 4_000;

/** The game's side of the drawing desk: asks for one picture at a time and
 * collects it when it is done, so a slow device sees fewer pictures, not a stall. */
export class Painter {
  busy = false;
  private send!: (order: Order, transfer: Transferable[]) => void;
  private worker?: Worker;
  private print?: Print;
  private spare?: ArrayBuffer;
  private tell: () => void = () => undefined;
  private built = false;
  private closed = false;

  /** Resolves once the first picture is drawn; `whole` also waits, for a while,
   * for every scene to be built. Rejects when nothing can be drawn. */
  static async open(first: Omit<Order, 'pixels'>, whole: boolean) {
    const painter = new Painter();
    try {
      await painter.start(first);
      if (whole) await painter.until(() => painter.built, BUILD_TIMEOUT_MS).catch(() => undefined);
      return painter;
    } catch (error) {
      painter.close();
      throw error;
    }
  }

  private async start(first: Omit<Order, 'pixels'>) {
    let failed = false;
    try {
      const worker = this.worker = new Worker(new URL('./pixel/film-worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<Print>) => this.receive(data);
      worker.onerror = (event) => { event.preventDefault(); failed = true; this.tell(); };
      this.send = (order, transfer) => worker.postMessage(order, transfer);
      this.ask(first);
      await this.until(() => failed || Boolean(this.print), OPEN_TIMEOUT_MS);
      if (!failed) return;
    } catch { /* No workers here: draw beside the game instead. */ }
    this.worker?.terminate();
    this.worker = undefined;
    this.busy = false;
    const { openDesk } = await import('./pixel/film-frame'), take = openDesk((print) => this.receive(print));
    this.send = (order) => { window.setTimeout(() => { if (!this.closed) take(order); }); };
    this.ask(first);
    await this.until(() => Boolean(this.print), OPEN_TIMEOUT_MS);
  }

  private until(done: () => boolean, ms: number) {
    return new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('The opening film took too long to draw.')), ms);
      this.tell = () => { if (done()) { window.clearTimeout(timeout); resolve(); } };
      this.tell();
    });
  }

  private receive(print: Print) {
    if (this.closed) return;
    if (print.pixels) { this.print = print; this.busy = false; } else this.built = true;
    this.tell();
  }

  ask(order: Omit<Order, 'pixels'>) {
    const pixels = this.spare;
    this.spare = undefined;
    this.busy = true;
    this.send({ ...order, pixels }, pixels ? [pixels] : []);
  }

  /** Copies a finished picture onto the canvas. Returns its shot, or nothing if none is waiting. */
  show(context: CanvasRenderingContext2D) {
    const print = this.print;
    if (!print?.pixels) return undefined;
    context.putImageData(new ImageData(new Uint8ClampedArray(print.pixels), PW, PH), 0, 0);
    this.spare = print.pixels;
    this.print = undefined;
    return print.shot;
  }

  close() {
    this.closed = true;
    this.worker?.terminate();
  }
}
