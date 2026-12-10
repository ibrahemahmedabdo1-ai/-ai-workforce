# Employee portrait workflow

- Employee portraits are fictional, photorealistic adult staff-directory images.
- The owner-only `POST /api/image` action `employee.generate` creates and persists a portrait in the employee profile JSON.
- The `employee.photo` action returns one saved portrait on demand. Bulk dashboard responses omit the image payload to avoid oversized API responses.
- Team and workforce screens hydrate saved portraits using the authenticated photo endpoint.
- Image generation remains disabled unless `GEMINI_IMAGE_GENERATION_ENABLED=true` is explicitly configured in Vercel. This is intentional: do not enable image generation until the Gemini account's image-generation quota and any billing exposure have been confirmed.
- The team console includes an eight-employee missing-photo batch action for the known incomplete profiles. It processes portraits sequentially and stops on quota or configuration errors.
