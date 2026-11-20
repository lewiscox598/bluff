// A stand-in for JUnit 4's @Test (task P4-15), so CaptureCoreTest runs on the JDK tonight with no download.
// Gradle uses the real JUnit 4.13.2; nothing here is in any build. Run by mobile/test/android-capture.test.ts.
package org.junit;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

@Retention(RetentionPolicy.RUNTIME)
@Target(ElementType.METHOD)
public @interface Test {}
