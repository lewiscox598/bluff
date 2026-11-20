// A small JSON reader and string quoter for the API's messages (task P4-15), so the core needs no library and
// runs on the plain JVM in tests (Android's org.json is not there). It reads objects, arrays, strings, numbers,
// true, false and null, and refuses anything else, including trailing text and nesting deeper than 32.
package com.lewiscox.bluff.capture;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

final class Json {
    private final String s;
    private int i = 0;

    private Json(String s) { this.s = s; }

    static Object parse(String text) {
        Json j = new Json(text);
        Object value = j.value(0);
        j.space();
        if (j.i != text.length()) throw new IllegalArgumentException("trailing text");
        return value;
    }

    static String quote(String text) {
        StringBuilder b = new StringBuilder("\"");
        for (char c : text.toCharArray()) {
            if (c == '"' || c == '\\') b.append('\\').append(c);
            else if (c < 0x20) b.append(String.format("\\u%04x", (int) c));
            else b.append(c);
        }
        return b.append('"').toString();
    }

    private void space() { while (i < s.length() && " \t\r\n".indexOf(s.charAt(i)) >= 0) i += 1; }

    private IllegalArgumentException bad() { return new IllegalArgumentException("bad JSON at " + i); }

    private Object value(int depth) {
        if (depth > 32) throw bad();
        space();
        if (i >= s.length()) throw bad();
        char c = s.charAt(i);
        if (c == '{') return object(depth);
        if (c == '[') return array(depth);
        if (c == '"') return string();
        if (s.startsWith("true", i)) { i += 4; return Boolean.TRUE; }
        if (s.startsWith("false", i)) { i += 5; return Boolean.FALSE; }
        if (s.startsWith("null", i)) { i += 4; return null; }
        return number();
    }

    private Map<String, Object> object(int depth) {
        Map<String, Object> out = new LinkedHashMap<>();
        i += 1; space();
        if (i < s.length() && s.charAt(i) == '}') { i += 1; return out; }
        while (true) {
            space();
            if (i >= s.length() || s.charAt(i) != '"') throw bad();
            String key = string();
            space();
            if (i >= s.length() || s.charAt(i) != ':') throw bad();
            i += 1;
            out.put(key, value(depth + 1));
            space();
            if (i >= s.length()) throw bad();
            if (s.charAt(i) == ',') { i += 1; continue; }
            if (s.charAt(i) == '}') { i += 1; return out; }
            throw bad();
        }
    }

    private List<Object> array(int depth) {
        List<Object> out = new ArrayList<>();
        i += 1; space();
        if (i < s.length() && s.charAt(i) == ']') { i += 1; return out; }
        while (true) {
            out.add(value(depth + 1));
            space();
            if (i >= s.length()) throw bad();
            if (s.charAt(i) == ',') { i += 1; continue; }
            if (s.charAt(i) == ']') { i += 1; return out; }
            throw bad();
        }
    }

    private String string() {
        StringBuilder b = new StringBuilder();
        i += 1;
        while (i < s.length()) {
            char c = s.charAt(i++);
            if (c == '"') return b.toString();
            if (c != '\\') { b.append(c); continue; }
            if (i >= s.length()) throw bad();
            char e = s.charAt(i++);
            switch (e) {
                case '"': case '\\': case '/': b.append(e); break;
                case 'b': b.append('\b'); break;
                case 'f': b.append('\f'); break;
                case 'n': b.append('\n'); break;
                case 'r': b.append('\r'); break;
                case 't': b.append('\t'); break;
                case 'u':
                    if (i + 4 > s.length()) throw bad();
                    try { b.append((char) Integer.parseInt(s.substring(i, i + 4), 16)); } catch (NumberFormatException x) { throw bad(); }
                    i += 4; break;
                default: throw bad();
            }
        }
        throw bad();
    }

    private Number number() {
        int start = i;
        while (i < s.length() && "+-0123456789.eE".indexOf(s.charAt(i)) >= 0) i += 1;
        if (start == i) throw bad();
        String n = s.substring(start, i);
        try {
            if (n.matches("-?\\d{1,18}")) return Long.parseLong(n);
            return Double.parseDouble(n);
        } catch (NumberFormatException e) { throw bad(); }
    }
}
