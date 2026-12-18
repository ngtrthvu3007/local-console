import type { Request, RequestHandler } from "express";
import { LOCAL_HOSTNAMES } from "@localconsole/core/shared";
import { HTTP_FORBIDDEN } from "../constants.ts";
import { HttpError } from "./error.ts";

const FORBIDDEN_ERROR_CODE = "Forbidden";
// Unknown Host = DNS rebinding: another site's domain pointed at 127.0.0.1 to read the API
const LOCAL_HOSTS = new Set<string>(LOCAL_HOSTNAMES);
// No Sec-Fetch-Site = not a browser (curl, tests). Block same-site too: other apps on localhost are same-site
const TRUSTED_FETCH_SITES = new Set(["same-origin", "none"]);

export const isLocalHost = (request: Request) => LOCAL_HOSTS.has(request.hostname);

// The API has no login, so it only accepts requests from the console itself: other pages open in the
// browser must not call it (CSRF), e.g. POST flush Redis
export const localOnly: RequestHandler = (request, _response, next) => {
  const fetchSite = request.get("sec-fetch-site");
  const origin = request.get("origin");

  if (
    !isLocalHost(request) ||
    (fetchSite && !TRUSTED_FETCH_SITES.has(fetchSite)) ||
    (origin && URL.parse(origin)?.host !== request.get("host"))
  ) {
    next(
      new HttpError(HTTP_FORBIDDEN, FORBIDDEN_ERROR_CODE, "Only Local Console can call this API"),
    );

    return;
  }

  next();
};
