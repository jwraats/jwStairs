function center(step) {
  const { left, right } = step
  return {
    x: (left.x + right.x) / 2,
    y: (left.y + right.y) / 2,
    z: (left.z + right.z) / 2,
  }
}

function winding(points) {
  return points.reduce((area, [x, y], i) => {
    const [nextX, nextY] = points[(i + 1) % points.length]
    return area + x * nextY - y * nextX
  }, 0)
}

export function projectTreads(steps, project) {
  return steps.map((step, index) => {
    const next = steps[index + 1]
    const previous = steps[index - 1]
    const { left, right } = step
    const width = Math.hypot(right.x - left.x, right.y - left.y, right.z - left.z)
    const front = center(step)
    const neighbor = center(next ?? previous ?? step)
    const rise = Math.abs(neighbor.z - front.z)
    const thickness = Math.min(width * 0.13, Math.max(width * 0.05, rise * 0.4))

    // The layout measures the LED edge. Estimate the tread behind it from the adjacent step.
    const direction = next ? 1 : -1
    let dx = (neighbor.x - front.x) * direction
    let dy = (neighbor.y - front.y) * direction
    const useNeighbor = Math.hypot(dx, dy) > width * 0.01
    if (!useNeighbor) {
      const horizontalWidth = Math.hypot(right.x - left.x, right.y - left.y)
      dx = horizontalWidth ? (left.y - right.y) * 0.23 * width / horizontalWidth : 0
      dy = horizontalWidth ? (right.x - left.x) * 0.23 * width / horizontalWidth : width * 0.23
    }

    const back = (edge, nextEdge) => ({
      x: edge.x + 0.94 * (nextEdge ? nextEdge.x - edge.x : dx),
      y: edge.y + 0.94 * (nextEdge ? nextEdge.y - edge.y : dy),
      z: edge.z,
    })
    const top = [left, right, back(right, useNeighbor && next?.right), back(left, useNeighbor && next?.left)]
    const underside = top.map(point => ({ ...point, z: point.z - thickness }))
    const flipped = winding(top.map(({ x, y }) => [x, y])) < 0
    const vertices = top.map(project)
    const lowerVertices = underside.map(project)
    const faces = [
      { kind: 'tread', points: vertices },
      ...['riser', 'right', 'back', 'left'].map((kind, i) => {
        const j = (i + 1) % vertices.length
        return { kind, points: [vertices[j], vertices[i], lowerVertices[i], lowerVertices[j]] }
      }),
    ].filter(({ points }) => winding(points) * (flipped ? -1 : 1) < 0)
    const depth = vertices.reduce((sum, point) => sum + point[2], 0) / vertices.length

    return { number: step.step, faces, depth, bounds: [...vertices, ...lowerVertices] }
  }).sort((a, b) => a.depth - b.depth)
}
