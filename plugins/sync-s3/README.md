S3 Cloud Sync connects Yuyu Code's end-to-end encrypted Cloud Sync to any S3-compatible object storage bucket, including AWS S3, Cloudflare R2, MinIO, RustFS, Garage, Aliyun OSS, and Tencent COS.

What is encrypted, and what is not:
Yuyu Code encrypts the content of every item on your computer with your Sync Master Key, and hands only the ciphertext to this plugin, so the storage service cannot read it. The manifest, manifest.json, is not encrypted. It lists all items by name, such as project folder names and plugin IDs, with their sizes and times.

Large object support:
Payloads larger than 180 KB are transparently chunked on write and reassembled on read so encrypted items up to Yuyu Code's 2 MiB limit sync reliably within the 256 KiB sandbox fetch cap.

Several computers at once:
Your computers may sync at the same moment. Where the service does not compare versions, one of them can replace what another has just saved; a later sync lists it again once a minute has passed. If a sync reports a conflict or a missing manifest, sync again. If new content is not visible to a computer yet, a later sync picks it up; for settings, app preferences and projects, and in earlier versions of Yuyu Code, the sync stops with a message until then. An item whose content is still missing an hour after its upload is named under Settings > Cloud sync, which says how to upload it again. Update the plugin on all your computers: earlier versions do not list their own changes again. If you reach the storage through a gateway such as Alist, connect all your computers to the same one: a gateway keeps its list of files for a while, so a computer with one of its own sees late what the others have uploaded.

Quick setup:
1. Enter your S3 Endpoint URL, Bucket, Region, Access Key ID, and Secret Access Key.
2. For Path Style services (Cloudflare R2, MinIO, self-hosted S3), enter the service endpoint such as https://<account-id>.r2.cloudflarestorage.com or http://127.0.0.1:9000.
3. For Virtual-Hosted Style services (Aliyun OSS, Tencent COS, AWS S3 virtual-hosted), put the bucket host directly in Endpoint URL (for example https://<bucket>.oss-cn-hangzhou.aliyuncs.com) so Yuyu Code authorizes that exact origin.
4. Click Test connection on the plugin page, then choose S3 Object Storage under Settings > Cloud sync.
