---
title: "Amazon S3 Vectors"
description: "Local Amazon S3 Vectors console for Floci. Create vector buckets and indexes, browse the vectors your app writes with their metadata, and find the ones most similar to a vector."
---

# ![](/icons/services/s3vectors.svg) Amazon S3 Vectors

Create vector buckets and indexes, browse the vectors your app writes, and find the ones most similar to a vector. Handy to check what your search or RAG app stores before you use AWS.

A **vector bucket** is separate from a regular S3 bucket. It holds **indexes**, and every vector in an index has the same dimension and is compared the same way.

## Features

### Vector buckets

- List vector buckets; find by name.
- **Create vector bucket** with a name.
- **Delete** one or several buckets, with every index and vector in them.
- **Stack: X** link to CloudFormation when the bucket was created by a stack.

### Indexes

- List the indexes of a bucket; find by name.
- **Create index**: dimension, distance metric (cosine or Euclidean) and non-filterable metadata keys. None of these can be changed later.
- See an index's ARN, dimension, distance metric and non-filterable keys.
- **Delete** one or several indexes, with every vector in them.

### Vectors

- Browse vectors page by page with a summary of their metadata.
- Open a vector to read its full metadata and its values, and copy them.
- **Find similar**: select a vector to see the ones closest to it, with their distance. A smaller distance means more similar.
- **Delete** a vector.

### Connect your app

- Node.js and Python samples that write a vector and search the index, filled in with your bucket, index and dimension.

## Typical workflow

1. On **Vector buckets**, choose **Create vector bucket**.
2. In the bucket, choose **Create index** and enter the dimension of your embedding model.
3. Copy the code from the **Connect your app** tab into your app and run it.
4. On the **Vectors** tab, check the metadata your app wrote. Select a vector and choose **Find similar** to see whether the results make sense.

## Works with

- [AWS CloudFormation](./cloudformation.md): vector buckets and indexes created by a stack link to it.

## MCP tools

<!--@include: ../guide/mcp.md#s3vectors-->

Not on by default: add `s3vectors` to `services`, or use `services=all`. See the [MCP guide](../guide/mcp.md).

## Limitations

- AWS returns at most 100 results per search. Floci has no limit, so check larger numbers on AWS.
- Floci keeps vectors in memory: about 220 MB in total with 5,000 vectors of 1,024 dimensions, and 730 MB with 20,000.
- The console can't add or edit a vector: your app writes them.
- There is no total number of vectors, because AWS has no API for it.
