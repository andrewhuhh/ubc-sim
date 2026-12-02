import { economy } from '../../net/ledger.js';

/** The fish notebook, kept by the server (land in economy/actions.js) and read here. */
export class FishBook {
  get data() {
    return economy().fishbook;
  }

  get total() {
    return this.data.total;
  }
}
