package io.github.nemios11.cvgenerator.web;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Fault injection for the rollback drill (deploy/drill.sh, ADR 0007 part 4).
 *
 * <p>Off unless {@code cv.fault-injection.paths} is set (environment variable
 * {@code CV_FAULT_INJECTION_PATHS}, comma-separated request paths). When set, those
 * endpoints answer 500 after authentication and handler mapping, so the failure is
 * counted by the HTTP server metrics under the endpoint's own {@code uri} tag, exactly
 * like a real bug: the deploy "status" tool sees it, the watchdog rolls back.
 *
 * <p>Only the drill images set the variable; deploy/stack.sh refuses to release a
 * drill version to production.
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty("cv.fault-injection.paths")
public class FaultInjectionConfig implements WebMvcConfigurer {

    private static final Logger log = LoggerFactory.getLogger(FaultInjectionConfig.class);

    private final Set<String> paths;

    FaultInjectionConfig(@Value("${cv.fault-injection.paths}") List<String> paths) {
        this.paths = paths.stream().map(String::trim).filter(p -> !p.isEmpty()).collect(Collectors.toUnmodifiableSet());
        log.warn("FAULT INJECTION ACTIVE: {} answer 500 (rollback drill image)", this.paths);
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new HandlerInterceptor() {
            @Override
            public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler)
                    throws Exception {
                if (!paths.contains(request.getRequestURI())) {
                    return true;
                }
                response.sendError(HttpServletResponse.SC_INTERNAL_SERVER_ERROR);
                return false;
            }
        });
    }
}
