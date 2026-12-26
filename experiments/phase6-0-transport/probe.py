"""Local transport fixture. Synthetic identities only. No external service."""
import asyncio
import json
import platform
import aiohttp
from aiohttp import web

def encode(data):
    return json.dumps(data, sort_keys=True, separators=(",", ":"))

async def trial(mode, target):
    # Each trial represents one room. The server supplies both trusted test roles.
    sockets = {}
    seen = {}
    state = {"area": None, "phase": "active", "rv": 1, "hv": 1, "target": None}
    def view(role):
        result = dict(phase=state["phase"], main={"candidates": ["A", "B"], "due": 60},
                      area=state["area"], v=state[role[0]+"v"])
        if role == "runner":
            result["target"] = state["target"]
        return result

    async def emit(role):
        if role in sockets:
            sock, _ = sockets[role]
            data = encode(view(role))
            if mode == "sse":
                await sock.write(("data: " + data + "\n\n").encode())
            else:
                await sock.send_str(data)

    async def stream(req):
        role = req.cookies.get("test_identity")
        if role not in ("runner", "hunter"):
            raise web.HTTPForbidden()
        if mode == "sse":
            sock = web.StreamResponse(headers={"Content-Type":"text/event-stream"})
        else:
            sock = web.WebSocketResponse()
        await sock.prepare(req)
        closed = asyncio.Event()
        sockets[role] = sock, closed
        try:
            await emit(role)
            if mode == "sse":
                while req.transport and not req.transport.is_closing():
                    await asyncio.sleep(.005)
            else:
                async for _ in sock:
                    pass
        finally:
            sockets.pop(role, None)
            closed.set()
        return sock

    async def move(req):
        if req.cookies.get("test_identity") != "runner":
            raise web.HTTPForbidden()
        data = await req.json()
        key = data["id"]
        if key in seen:
            return web.Response(status=200 if seen[key] == data else 409)
        seen[key] = data
        state["target"] = data["target"]
        state["rv"] += 1
        await emit("runner")
        return web.Response(status=201)

    async def broadcast(**changes):
        state.update(changes)
        state["rv"] += 1
        state["hv"] += 1
        for role in ("runner", "hunter"):
            await emit(role)

    app = web.Application()
    app.router.add_get("/stream", stream)
    app.router.add_post("/move", move)
    server = web.AppRunner(app)
    await server.setup()
    site = web.TCPSite(server, "127.0.0.1", 0)
    await site.start()
    base = "http://127.0.0.1:" + str(server.addresses[0][1])
    history = []
    try:
        async with aiohttp.ClientSession(base_url=base, cookie_jar=aiohttp.DummyCookieJar()) as client:
            async def connect(role):
                cookie = {"test_identity": role}
                if mode == "sse":
                    return await client.get("/stream", cookies=cookie)
                return await client.ws_connect("/stream", headers={"Cookie": "test_identity=" + role})

            async def receive(sock):
                if mode == "sse":
                    raw = (await sock.content.readuntil(b"\n\n")).decode()
                    assert raw.startswith("data: ") and raw.endswith("\n\n")
                    return json.loads(raw[6:-2])
                return await sock.receive_json()

            async def read_hunter(sock, version, area, phase="active"):
                data = await receive(sock)
                expected = dict(v=version, area=area, phase=phase,
                                main={"candidates":["A","B"], "due":60})
                assert data == expected, data
                history.append(data)

            async def disconnect(sock, role):
                closed = sockets[role][1]
                if mode == "sse":
                    sock.close()
                else:
                    await sock.close()
                await closed.wait()

            async def post(value, status, role="runner"):
                async with client.post("/move", cookies={"test_identity":role},
                                       json={"id":"m1","target":value}) as resp:
                    assert resp.status == status

            runner = await connect("runner")
            hunter = await connect("hunter")
            assert (await receive(runner))["target"] is None
            await read_hunter(hunter, 1, None)
            await post(target, 403, "hunter")
            await post(target, 201)
            assert (await receive(runner))["target"] == target
            await post(target, 200)
            await post("other", 409)
            assert len(seen) == 1 and state["rv"] == 2 and state["target"] == target
            # An extra private update on the hunter stream would be read here.
            await broadcast(area="north")
            await read_hunter(hunter, 2, "north")
            assert (await receive(runner))["v"] == 3
            await disconnect(hunter, "hunter")
            await broadcast(area="unknown")
            await broadcast(area="south")
            hunter = await connect("hunter")
            await read_hunter(hunter, 4, "south")
            await broadcast(phase="stopped")
            await read_hunter(hunter, 5, "south", "stopped")
            for sock, role in ((hunter,"hunter"),(runner,"runner")):
                await disconnect(sock, role)
    finally:
        await server.cleanup()
    return history

async def main():
    if not __debug__:
        raise RuntimeError("Run without -O")
    print("Python", platform.python_version(), "aiohttp", aiohttp.__version__)
    ref = None
    for mode in ["sse", "websocket"]:
        for target in ["A", "B"]:
            events = await asyncio.wait_for(trial(mode, target), timeout=10)
            if ref is None:
                ref = events
            assert events == ref
            print(mode, target, "PASS", [e["v"] for e in events])
    print("Common hunter trace:", encode(ref))
asyncio.run(main())
