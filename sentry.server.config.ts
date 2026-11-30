import * as Sentry from "@sentry/nextjs";
import { baseOptions, sentryDsn } from "@/lib/sentry-options";

const dsn = sentryDsn("server");
if (dsn) Sentry.init(baseOptions(dsn));
