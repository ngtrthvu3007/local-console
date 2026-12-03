import { EC2Client } from "@aws-sdk/client-ec2";
import { createEc2Service } from "@localconsole/core/ec2";
import { useCoreService } from "@shared/aws.ts";

export const useEc2Service = () => useCoreService(EC2Client, createEc2Service);
