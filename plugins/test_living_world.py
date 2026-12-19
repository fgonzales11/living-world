# /// script
# requires-python = ">=3.11"
# dependencies = ["mcp==1.30.0"]
# ///
import asyncio, json, os, subprocess, tempfile
from pathlib import Path
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

plugin = Path(__file__).resolve().parent / "living-world-spatial-intelligence"
repo = plugin.parents[1]
async def main():
    config = json.loads((plugin/"mcp.json").read_text().replace("${PLUGIN_ROOT}", str(plugin)))
    spec = config["mcpServers"]["living-world"]
    params = StdioServerParameters(command=spec["command"], args=spec["args"], env={"SI_BOSTON_ROOT":str(repo)})
    async with stdio_client(params) as (r,w), ClientSession(r,w) as session:
        await session.initialize()
        print([t.name for t in (await session.list_tools()).tools])
        async def call(tool, **args):
            result = await session.call_tool(tool, args)
            assert not result.isError, result.content
            return result.structuredContent or json.loads(result.content[0].text)
        cities = await call("list_cities")
        print(len(cities["configured"]), "cities")
        for entry in cities["configured"]:
            info = await call("inspect_city", city_id=entry["id"])
            assert info["config"]["id"] == entry["id"]
        assert (await session.call_tool("inspect_city", {"city_id":"../"})).isError
        print((await call("search_sources",city_id="boston",query="MBTA"))["total"], "MBTA hits")
        point = await call("project_point",city_id="boston",lat=42.36,lon=-71.05)
        js = 'import {toX,toZ} from "./shared/geo.ts";console.log(JSON.stringify([toX(-71.05),toZ(42.36)]))'
        xy = json.loads(subprocess.check_output(["node","--import","tsx","--input-type=module","-e",js],cwd=repo,env=dict(os.environ,CITY="boston")))
        assert all(abs(point[k]-v)<1e-8 for k,v in zip(("x","z"),xy))
        print(point)
        audit = await call("audit_atlas")
        print(audit)
        assert audit["total"] == len(cities["atlas"])
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root/"streaming").mkdir()
        (root/"streaming/atlas-places.txt").write_text("sample|Sample|40|-70|10|Sample\n")
        params.env["SI_BOSTON_ROOT"] = tmp
        async with stdio_client(params) as (r,w), ClientSession(r,w) as session:
            await session.initialize()
            assert "missing shore.bin.gz" in (await call("audit_atlas"))["failures"]["sample-streamed"]
            print("Missing cache detected")
asyncio.run(main())
