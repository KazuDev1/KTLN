@echo off
REM Build and Test Credit Scorecard Client

echo ========================================
echo Building scorecard-client with dependencies...
echo ========================================

cd ..
call gradlew :scorecard-client:build

echo.
echo ========================================
echo Compiling test class...
echo ========================================

cd test-client

REM Get all JARs from scorecard-client build
set CLASSPATH=..\scorecard-client\build\libs\*

REM Also need to add Gradle cache dependencies
set GRADLE_CACHE=%USERPROFILE%\.gradle\caches\modules-2\files-2.1

REM Compile
javac -cp "%CLASSPATH%;%GRADLE_CACHE%\com.squareup.okhttp3\okhttp\4.10.0\*;%GRADLE_CACHE%\com.squareup.okio\okio-jvm\3.0.0\*;%GRADLE_CACHE%\com.google.code.gson\gson\2.10.1\*" TestCreditScorecard.java

if %ERRORLEVEL% NEQ 0 (
    echo.
    echo ❌ Compilation failed!
    echo 💡 Trying alternative: Use Gradle to build test...
    pause
    exit /b 1
)

echo.
echo ========================================
echo Running test...
echo ========================================
echo.

REM Run
java -cp ".;%CLASSPATH%;%GRADLE_CACHE%\com.squareup.okhttp3\okhttp\4.10.0\*;%GRADLE_CACHE%\com.squareup.okio\okio-jvm\3.0.0\*;%GRADLE_CACHE%\com.google.code.gson\gson\2.10.1\*" TestCreditScorecard

echo.
pause
