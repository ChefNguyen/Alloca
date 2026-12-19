function handler(event) {
    var request = event.request;
    var uri = request.uri;
    if (uri === '/api' || uri.indexOf('/api/') === 0 || uri.indexOf('/maps/') === 0) {
        return request;
    }

    var lastSegment = uri.slice(uri.lastIndexOf('/') + 1);
    if (uri.indexOf('/assets/') !== 0 && lastSegment.indexOf('.') === -1) {
        request.uri = '/index.html';
    }
    return request;
}
