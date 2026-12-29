import { Navigate } from "react-router";
import { IconVector } from "@tabler/icons-react";
import type { ServiceDefinition } from "../../registry.ts";
import { lazyPage } from "@shared/lazyPage.ts";
import {
  S3VECTORS_ROUTE_PATTERNS,
  S3VECTORS_SERVICE_ID,
  s3vectorsRoutes,
} from "@localconsole/core/s3vectors";

export const s3vectorsService: ServiceDefinition = {
  id: S3VECTORS_SERVICE_ID,
  name: "S3 Vectors",
  fullName: "Amazon S3 Vectors",
  description: "Vector buckets and indexes: browse vectors and find similar ones",
  icon: IconVector,
  category: "storage",
  group: "storage",
  flociKeys: ["s3vectors"],
  navigation: [{ text: "Vector buckets", href: s3vectorsRoutes.buckets }],
  routes: [
    { index: true, element: <Navigate to={s3vectorsRoutes.buckets} replace /> },
    {
      path: S3VECTORS_ROUTE_PATTERNS.buckets,
      ...lazyPage(() => import("./pages/BucketList.tsx"), "BucketList"),
    },
    {
      path: S3VECTORS_ROUTE_PATTERNS.createBucket,
      ...lazyPage(() => import("./pages/CreateBucket.tsx"), "CreateBucket"),
    },
    {
      path: S3VECTORS_ROUTE_PATTERNS.bucket,
      ...lazyPage(() => import("./pages/BucketDetail.tsx"), "BucketDetail"),
    },
    {
      path: S3VECTORS_ROUTE_PATTERNS.createIndex,
      ...lazyPage(() => import("./pages/CreateIndex.tsx"), "CreateIndex"),
    },
    {
      path: S3VECTORS_ROUTE_PATTERNS.index,
      ...lazyPage(() => import("./pages/IndexDetail.tsx"), "IndexDetail"),
    },
  ],
};
