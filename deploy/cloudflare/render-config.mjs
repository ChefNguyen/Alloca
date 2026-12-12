import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const output = process.argv[2];
const serviceId = process.env.CLOUDFLARE_VPC_SERVICE_ID ?? "";
if (!output || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(serviceId)) {
    throw new Error("Provide an output path and a valid CLOUDFLARE_VPC_SERVICE_ID");
}

const configFile = new URL("./wrangler.json", import.meta.url);
const config = JSON.parse(await readFile(configFile, "utf8"));
config.main = fileURLToPath(new URL(config.main, configFile));
config.assets.directory = fileURLToPath(new URL(config.assets.directory, configFile));
config.vpc_services = [{ binding: "ALLOCA_ORIGIN", service_id: serviceId }];
await writeFile(output, JSON.stringify(config, null, 2));
