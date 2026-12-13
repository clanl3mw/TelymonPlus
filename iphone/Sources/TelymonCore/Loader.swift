import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public struct LoadError: LocalizedError, Sendable {
    public let message: String
    public var errorDescription: String? { message }
    public init(_ m: String) { message = m }
}

/// Downloads playlists with a timeout and readable errors.
public enum PlaylistLoader {
    public static func download(_ urlString: String, timeout: TimeInterval = 45) async throws -> String {
        let trimmed = urlString.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: trimmed), let scheme = url.scheme?.lowercased(),
              scheme == "http" || scheme == "https"
        else { throw LoadError("El enlace debe empezar por http:// o https://") }

        var req = URLRequest(url: url, timeoutInterval: timeout)
        req.setValue("TelymonPlus/1.0", forHTTPHeaderField: "User-Agent")
        req.setValue("*/*", forHTTPHeaderField: "Accept")
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: req)
        } catch let e as URLError {
            switch e.code {
            case .timedOut: throw LoadError("La lista tardó demasiado en descargarse")
            case .notConnectedToInternet: throw LoadError("No hay conexión a internet")
            case .cannotFindHost, .cannotConnectToHost, .dnsLookupFailed:
                throw LoadError("No se pudo conectar. Revisa el enlace y tu conexión")
            default: throw LoadError("No se pudo descargar la lista (\(e.localizedDescription))")
            }
        }
        if let http = response as? HTTPURLResponse, !(200..<300).contains(http.statusCode) {
            throw LoadError("El servidor respondió \(http.statusCode)")
        }
        return try decode(data)
    }

    /// Text of an M3U file (UTF-8, or Latin-1 as used by some old lists).
    public static func decode(_ data: Data) throws -> String {
        guard let text = String(data: data, encoding: .utf8) ?? String(data: data, encoding: .isoLatin1) else {
            throw LoadError("No se pudo leer el archivo")
        }
        guard M3UParser.looksLikeM3U(text) else {
            throw LoadError("No contiene una lista M3U válida")
        }
        return text
    }
}
