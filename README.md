# IFC Structure

Browse an IFC model as a searchable spatial tree, inspect and filter by IFC properties, and highlight or locate elements in the StreamBIM viewer. Load a published IFC model from the current StreamBIM project or open a local `.ifc` file.

[Open IFC Structure](https://ifc-structure.vercel.app) · [StreamBIM Widget Hub](https://streambim-widgets.pages.dev/)

## Run locally

```sh
npm ci
npm run dev
```

Open http://localhost:3000 and choose an IFC file. Run `npm run build` for a production build.

## Use in StreamBIM

Ask StreamBIM Support to allowlist the widget URL for your project. Add these entries to the existing `widgets` and `sources` arrays in the project configuration.

```json
{
  "widgets": [
    {
      "id": "ifc-structure",
      "messageKey": "IFCStructure",
      "name": "IFC Structure",
      "rootUrl": "https://ifc-structure.vercel.app"
    }
  ],
  "sources": [
    {
      "embed": true,
      "widget": "ifc-structure",
      "lookups": [],
      "name": "IFC Structure",
      "url": {
        "baseUrl": "https://ifc-structure.vercel.app"
      }
    }
  ]
}
```

## Permissions and data

The widget uses the signed-in StreamBIM user's permissions to list published IFC documents and download the selected model to the browser. IFC parsing runs locally in a browser worker. The widget loads Pyodide and IfcOpenShell from jsDelivr. Model data stays in the browser during parsing.

## Third-party code

The bundled [StreamBIM Widget API](https://github.com/streambim/streambim-widget-api) is distributed under [Rendra's MIT license](public/streambim-widget-api.LICENSE).
