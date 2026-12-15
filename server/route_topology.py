"""Metric topology from RailWorks ribbons and explicit network connections."""
import heapq
import math
import xml.etree.ElementTree as ET


def parse_topology(xml_path):
    ribbons, markers, junctions = {}, [], []
    for _, node in ET.iterparse(xml_path, events=("end",)):
        if node.tag == "Network-cTrackRibbon":
            identity = node.findtext("./RibbonID/cGUID/DevString")
            length = float(node.findtext("_length", "nan"))
            if identity and math.isfinite(length) and length > 0:
                ribbons[identity] = length
                for marker in node.iter("Network-cTrackMarkerProperty"):
                    name = marker.findtext(".//DisplayName")
                    start = float(marker.findtext("_start", "nan"))
                    end = float(marker.findtext("_end", "nan"))
                    if name and all(math.isfinite(v) and 0 <= v <= length for v in (start, end)):
                        markers.append({
                            "id": marker.findtext(".//EntityID/cGUID/DevString"),
                            "name": name, "ribbonId": identity, "startM": start, "endM": end,
                        })
            node.clear()
        elif node.tag == "Network-cTrackNode":
            connections = []
            for connection in node.findall("./Connection/Network-cNetworkNode-sRConnection"):
                identity = connection.findtext("./_id/cGUID/DevString")
                position = connection.findtext("./_end/cNormFloat/Position")
                if identity and position in ("0", "1"):
                    connections.append([identity, int(position)])
            if len(connections) > 1:
                junctions.append(connections)
            node.clear()
    return {"ribbons": ribbons, "markers": markers, "junctions": junctions}


class RouteTopology:
    def __init__(self, data):
        self.lengths = data["ribbons"]
        self.graph = {}
        for ribbon, length in self.lengths.items():
            self._join((ribbon, 0), (ribbon, 1), length)
        for connections in data["junctions"]:
            valid = [tuple(c) for c in connections if c[0] in self.lengths]
            for a in valid:
                for b in valid:
                    if a != b:
                        self._join(a, b, 0)

    def _join(self, a, b, length):
        self.graph.setdefault(a, {})[b] = length
        self.graph.setdefault(b, {})[a] = length

    def distance(self, start_ribbon, start_m, target_ribbon, target_m):
        """Shortest structural path. Switch alignment and direction require live validation."""
        for ribbon, offset in ((start_ribbon, start_m), (target_ribbon, target_m)):
            if ribbon not in self.lengths or not math.isfinite(offset) or not 0 <= offset <= self.lengths[ribbon]:
                return None
        best = abs(start_m - target_m) if start_ribbon == target_ribbon else math.inf
        pending = [(start_m, (start_ribbon, 0)),
                   (self.lengths[start_ribbon] - start_m, (start_ribbon, 1))]
        heapq.heapify(pending)
        visited = {}
        while pending:
            distance, node = heapq.heappop(pending)
            if distance >= best or distance >= visited.get(node, math.inf):
                continue
            visited[node] = distance
            if node[0] == target_ribbon:
                remaining = target_m if node[1] == 0 else self.lengths[target_ribbon] - target_m
                best = min(best, distance + remaining)
            for neighbor, length in self.graph.get(node, {}).items():
                total = distance + length
                if total < visited.get(neighbor, math.inf):
                    heapq.heappush(pending, (total, neighbor))
        return best if math.isfinite(best) else None
