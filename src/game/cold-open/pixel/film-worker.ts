import { openDesk, type Order, type Print } from './film-frame';

/** Draws the film away from the game, so a slow picture never holds up sound or input. */
const host = self as unknown as { postMessage: (print: Print, transfer: Transferable[]) => void; onmessage: (event: MessageEvent<Order>) => void };
const take = openDesk((print, transfer) => host.postMessage(print, transfer));
host.onmessage = ({ data }) => take(data);
