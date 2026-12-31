// Doshka credentials for n8n: API key (dk_…) and site address. The key is sent as Authorization: Bearer;
// the Test button in n8n checks it with GET /api/v1/me.
"use strict";

class DoshkaApi {
  constructor() {
    this.name = "doshkaApi";
    this.displayName = "Doshka API";
    this.icon = "file:doshka.svg";
    this.documentationUrl = "https://doshka-online.ru/en/developers";
    this.properties = [
      {
        displayName: "API Key",
        name: "apiKey",
        type: "string",
        typeOptions: { password: true },
        default: "",
        required: true,
        description: "Doshka home page → API keys → Create key. The key (dk_…) is shown once.",
      },
      {
        displayName: "Site Address",
        name: "baseUrl",
        type: "string",
        default: "https://doshka-online.ru",
        description: "Change only if your organisation runs Doshka at another address",
      },
    ];
    this.authenticate = {
      type: "generic",
      properties: { headers: { Authorization: "=Bearer {{$credentials.apiKey}}" } },
    };
    this.test = {
      request: { baseURL: "={{$credentials.baseUrl.replace(/\\/+$/, '')}}", url: "/api/v1/me" },
    };
  }
}

module.exports = { DoshkaApi };
