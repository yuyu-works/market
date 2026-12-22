Draw pictures with your own image service, on the Images page in the left sidebar.

How to use it
1. Open Images in the left sidebar, press Add image service, and enter a name, the address, the model and the API key.
2. Describe the picture you want, choose the aspect ratio, the number of images (1, 2 or 4) and the quality, then press Generate.
3. Check the confirmation. It lists where the request goes, the model, the number of images, the prompt and every setting. Nothing is sent until you confirm it, and it lapses after 90 seconds.
4. The finished pictures appear on the page. Open one to see the original, and save the ones you want to keep.

Which services work
- Services with an OpenAI-compatible image API (images/generations) at a public HTTPS address, reached directly and not through a proxy.
- The model has to return the image data itself (b64_json), as the gpt-image models do. A service that only answers with a download link does not work yet: the request is sent and may be charged, but the picture cannot be fetched.

What it costs
- The plugin is free and does not know what your provider charges. Any request may cost money; your provider's bill is what counts.
- You confirm each batch on its own; there is no way to always allow them. If you decline, let the confirmation lapse, or cancel a batch while it waits its turn, nothing is sent.
- A batch you stop after it was sent may still be charged.
- If the app closes or loses its connection while it waits, the batch says that its result is unknown. The plugin never sends it again by itself. Another batch is a new request and may be charged again.

Where pictures and keys are kept
- Finished pictures stay on this computer for 15 minutes and are then removed. Save the ones you want to keep before that.
- You enter the address and the API key in a protected window of Yuyu Code. The key goes to the system keychain and is never synced. The plugin can read neither.
- The prompts and settings of your last 12 batches are kept on this computer, so that you can reuse them.

Not possible yet
- Editing with reference images, a gallery, taking pictures into a session, and letting an agent draw for you.

Requires Yuyu Code 0.2.7 or later.
