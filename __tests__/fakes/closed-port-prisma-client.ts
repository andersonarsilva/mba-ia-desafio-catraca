import { PrismaClient } from "@prisma/client";

const CLOSED_PORT_URL = "postgresql://catraca:catraca@127.0.0.1:1/catraca?connect_timeout=1";

export class ClosedPortPrismaClient extends PrismaClient {
  constructor() {
    super({ datasourceUrl: CLOSED_PORT_URL, log: [] });
  }
}
