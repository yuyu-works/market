WebDAV Cloud Sync connects Yuyu Code's end-to-end encrypted Cloud Sync to any WebDAV service, including Jianguoyun, Nextcloud, OwnCloud, Alist / OpenList, and Synology NAS.

What is encrypted, and what is not:
Yuyu Code encrypts the content of every item on your computer with your Sync Master Key, and hands only the ciphertext to this plugin, so the WebDAV service cannot read it. The manifest, manifest.json, is not encrypted. It lists all items by name, such as project folder names and plugin IDs, with their sizes and times.

Automatic folder creation and large object support:
Enter your WebDAV server URL (for example https://dav.jianguoyun.com/dav/) and a dedicated sync folder (default: yuyu-sync). Missing folders are created automatically via WebDAV MKCOL (supported in Yuyu Code 0.1.61+, with graceful fallback on older releases). Payloads larger than 180 KB are transparently chunked on write and reassembled on read so encrypted items up to Yuyu Code's 2 MiB limit sync reliably within the 256 KiB sandbox fetch cap.

Several computers at once:
Your computers may sync at the same moment. Where the server does not compare versions, one of them can replace what another has just saved; a later sync lists it again once a minute has passed. If a sync reports a conflict or a missing manifest, sync again. If new content is not visible to a computer yet, a later sync picks it up; for settings, app preferences and projects, and in earlier versions of Yuyu Code, the sync stops with a message until then. An item whose content is still missing an hour after its upload is named under Settings > Cloud sync, which says how to upload it again. Update the plugin on all your computers: earlier versions do not list their own changes again.

With Alist or OpenList, connect all your computers to the same one by its network address, and do not run one on each computer. Alist keeps its list of a folder for half an hour by default, so a computer with one of its own sees late what the others have uploaded.

Quick setup:
1. Enter the WebDAV Server URL, Sync folder (default yuyu-sync), Username, and Password or App Password.
2. Click Test connection on the plugin page to auto-create the folder if needed and verify read/write access.
3. Choose WebDAV Storage under Settings > Cloud sync.
