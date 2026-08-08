import type { Attachment } from "../types";
import { requestForm } from "./client";

// Upload a file to a channel. Returns the attachment descriptor that the send
// message call accepts. Files are stored server-side in UPLOAD_DIR or ./uploads
// and served back from /api/uploads/<name>.
export const uploadFile = (file: File, channelId: number) => {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("channelId", String(channelId));
  return requestForm<Attachment>("/upload", fd);
};
