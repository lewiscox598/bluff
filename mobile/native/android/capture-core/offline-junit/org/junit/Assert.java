// A stand-in for the few JUnit 4 asserts CaptureCoreTest uses (task P4-15), with a runner that calls each @Test
// method and exits non-zero on any failure. Gradle uses the real JUnit 4.13.2; nothing here is in any build.
package org.junit;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.Objects;

public final class Assert {
    private Assert() {}

    public static void assertTrue(boolean ok) { assertTrue("expected true", ok); }
    public static void assertTrue(String message, boolean ok) { if (!ok) throw new AssertionError(message); }
    public static void assertEquals(Object expected, Object actual) { assertEquals("not equal", expected, actual); }
    public static void assertEquals(String message, Object expected, Object actual) {
        if (!Objects.equals(expected, actual)) throw new AssertionError(message + ": expected " + expected + ", got " + actual);
    }
    public static void assertEquals(long expected, long actual) { if (expected != actual) throw new AssertionError("expected " + expected + ", got " + actual); }
    public static void assertEquals(float expected, float actual, float delta) {
        if (Math.abs(expected - actual) > delta) throw new AssertionError("expected " + expected + ", got " + actual);
    }
    public static void assertArrayEquals(byte[] expected, byte[] actual) { assertArrayEquals("arrays differ", expected, actual); }
    public static void assertArrayEquals(String message, byte[] expected, byte[] actual) {
        if (!Arrays.equals(expected, actual)) throw new AssertionError(message);
    }

    // java -cp ... org.junit.Assert com.example.SomeTest
    public static void main(String[] args) throws Exception {
        Class<?> c = Class.forName(args[0]);
        int passed = 0, failed = 0;
        for (Method m : c.getDeclaredMethods()) {
            if (!m.isAnnotationPresent(Test.class)) continue;
            try {
                m.invoke(c.getDeclaredConstructor().newInstance());
                passed += 1;
                System.out.println("pass " + m.getName());
            } catch (InvocationTargetException e) {
                failed += 1;
                System.out.println("FAIL " + m.getName() + ": " + e.getCause());
            }
        }
        System.out.println("junit-standin passed " + passed + " failed " + failed);
        System.exit(failed == 0 && passed > 0 ? 0 : 1);
    }
}
