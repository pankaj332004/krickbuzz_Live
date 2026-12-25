// Serves OpenAPI spec JSON and interactive Swagger UI at /api/docs (zero extra dependencies)
const express = require("express");
const path = require("path");
const fs = require("fs");

const router = express.Router();
const SWAGGER_PATH = path.resolve(__dirname, "../../docs/swagger.json");

router.get("/docs.json", (req, res) => {
  const spec = JSON.parse(fs.readFileSync(SWAGGER_PATH, "utf8"));
  return res.status(200).json(spec);
});

router.get("/docs", (req, res) => {
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Krikbuzz Live — Swagger API Docs</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.ui = SwaggerUIBundle({
        url: "/api/docs.json",
        dom_id: "#swagger-ui",
        persistAuthorization: true
      });
    </script>
  </body>
</html>`;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  return res.status(200).send(html);
});

module.exports = router;
